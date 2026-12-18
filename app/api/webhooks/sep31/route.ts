import { NextRequest, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { getPooledDb } from "@/lib/db/client";
import { ledgerTransactions, lendingPools, poolPositions } from "@/lib/db/schema";
import { discoverSep31Anchor, verifyAnchorSignature } from "@/lib/stellar/sep31";

/**
 * POST /api/webhooks/sep31
 *
 * Webhook callback handler from the SEP-31 Anchor.
 * Automatically processes status updates, verifies the signature, and updates pool positions.
 */
export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    const body = JSON.parse(rawBody);

    const txPayload = body.transaction ?? body;
    const { id: anchorTxId, status, stellar_transaction_id, message } = txPayload as {
      id: string;
      status: string;
      stellar_transaction_id?: string;
      message?: string;
    };

    if (typeof anchorTxId !== "string" || !anchorTxId || typeof status !== "string" || !status) {
      return NextResponse.json({ error: "Invalid webhook payload" }, { status: 400 });
    }

    // Always authenticate anchor callbacks, including on testnet, before
    // looking up or changing any transaction state.
    const sigHeader = request.headers.get("x-stellar-signature");
    if (!sigHeader) {
      return NextResponse.json({ error: "Signature header missing" }, { status: 401 });
    }

    const homeDomain = process.env.NEXT_PUBLIC_SEP24_ANCHOR_HOME_DOMAIN ?? "testanchor.stellar.org";
    try {
      let signingKey = process.env.SEP31_ANCHOR_SIGNING_KEY;
      if (!signingKey) {
        const endpoints = await discoverSep31Anchor(homeDomain);
        signingKey = endpoints.signingKey;
      }

      if (!await verifyAnchorSignature(rawBody, sigHeader, signingKey)) {
        return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
      }
    } catch (err) {
      console.error("Webhook signature verification failed:", err);
      return NextResponse.json({ error: "Signature verification processing failed" }, { status: 401 });
    }

    const db = getPooledDb();
    if (!db) {
      return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
    }

    const completed = status === "completed";
    const failed = status === "error" || status === "refunded";
    const metadataPatch = {
      anchorStatus: status,
      ...(completed ? { stellarTxHash: stellar_transaction_id ?? null } : {}),
      ...(failed ? {
        failureMessage: message ?? "Compliance check or payment failed at anchor",
        refunded: status === "refunded",
      } : {}),
    };

    const result = await db.transaction(async (tx) => {
      // PostgreSQL rechecks the pending predicate after acquiring the row
      // lock. Only the transaction that claims the row can credit liquidity.
      const [claimed] = await tx
        .update(ledgerTransactions)
        .set({
          status: completed ? "confirmed" : failed ? "failed" : "pending",
          metadata: sql`${ledgerTransactions.metadata} || ${JSON.stringify(metadataPatch)}::jsonb`,
        })
        .where(and(
          eq(ledgerTransactions.anchorTxId, anchorTxId),
          eq(ledgerTransactions.status, "pending"),
        ))
        .returning({
          id: ledgerTransactions.id,
          userId: ledgerTransactions.userId,
          amount: ledgerTransactions.amount,
          metadata: ledgerTransactions.metadata,
        });

      if (!claimed) {
        const [existing] = await tx
          .select({ id: ledgerTransactions.id })
          .from(ledgerTransactions)
          .where(eq(ledgerTransactions.anchorTxId, anchorTxId))
          .limit(1);
        return existing ? "already-processed" : "not-found";
      }

      if (!completed) return "updated";

      const { poolId } = claimed.metadata as { poolId?: string };
      if (!poolId) throw new Error("SEP-31 deposit is missing its pool ID");

      // Lock the pool before looking up the position so distinct deposits
      // completing concurrently in this pool can reuse an active position.
      const [pool] = await tx
        .update(lendingPools)
        .set({
          totalLiquidity: sql`${lendingPools.totalLiquidity} + ${claimed.amount}::numeric`,
          availableLiquidity: sql`${lendingPools.availableLiquidity} + ${claimed.amount}::numeric`,
        })
        .where(eq(lendingPools.id, poolId))
        .returning({ id: lendingPools.id });
      if (!pool) throw new Error("SEP-31 deposit pool no longer exists");

      const [existingPosition] = await tx
        .select({ id: poolPositions.id })
        .from(poolPositions)
        .where(and(
          eq(poolPositions.poolId, poolId),
          eq(poolPositions.lenderId, claimed.userId),
          eq(poolPositions.status, "active"),
        ))
        .limit(1);

      const [position] = existingPosition
        ? await tx
            .update(poolPositions)
            .set({ principalAmount: sql`${poolPositions.principalAmount} + ${claimed.amount}::numeric` })
            .where(eq(poolPositions.id, existingPosition.id))
            .returning({ id: poolPositions.id })
        : await tx
            .insert(poolPositions)
            .values({ poolId, lenderId: claimed.userId, principalAmount: claimed.amount, status: "active" })
            .returning({ id: poolPositions.id });

      await tx.update(ledgerTransactions)
        .set({ refId: position.id })
        .where(eq(ledgerTransactions.id, claimed.id));

      return "updated";
    });

    if (result === "not-found") {
      return NextResponse.json({ error: "Transaction not found" }, { status: 404 });
    }
    if (result === "already-processed") {
      return NextResponse.json({ success: true, message: "Transaction already processed" });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to process SEP-31 webhook:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
