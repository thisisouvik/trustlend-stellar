import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createFakeDb } from "../../helpers/fake-db";

const mockGetPooledDb = vi.fn();
const mockVerifySignature = vi.fn();
vi.mock("@/lib/db/client", () => ({ getPooledDb: () => mockGetPooledDb() }));
vi.mock("@/lib/stellar/sep31", () => ({
  discoverSep31Anchor: vi.fn(),
  verifyAnchorSignature: (...args: unknown[]) => mockVerifySignature(...args),
}));

vi.mock("drizzle-orm", () => ({
  and: (...terms: unknown[]) => terms,
  eq: (column: unknown, value: unknown) => ({ column, value }),
  sql: (strings: TemplateStringsArray, ...values: unknown[]) => ({ strings: [...strings], values }),
}));
vi.mock("@/lib/db/schema", () => ({
  ledgerTransactions: {
    id: "ledger.id", status: "ledger.status", anchorTxId: "ledger.anchor_tx_id",
    metadata: "ledger.metadata", amount: "ledger.amount", userId: "ledger.user_id",
  },
  lendingPools: { id: "pool.id", totalLiquidity: "pool.total", availableLiquidity: "pool.available" },
  poolPositions: {
    id: "position.id", poolId: "position.pool_id", lenderId: "position.lender_id",
    status: "position.status", principalAmount: "position.principal",
  },
}));

import { POST } from "@/app/api/webhooks/sep31/route";
import { ledgerTransactions, lendingPools, poolPositions } from "@/lib/db/schema";

const ORIGINAL_ENV = { ...process.env };

function request(signature?: string) {
  return new NextRequest("http://localhost/api/webhooks/sep31", {
    method: "POST",
    headers: signature ? { "x-stellar-signature": signature } : {},
    body: JSON.stringify({ id: "anchor-tx-1", status: "completed" }),
  });
}

describe("POST /api/webhooks/sep31", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE = "Test SDF Network ; September 2015";
    process.env.SEP31_ANCHOR_SIGNING_KEY = "G-ANCHOR-KEY";
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it("rejects unsigned webhooks on testnet before querying the ledger", async () => {
    const db = createFakeDb();
    mockGetPooledDb.mockReturnValue(db);

    const response = await POST(request());

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: "Signature header missing" });
    expect(mockVerifySignature).not.toHaveBeenCalled();
    expect(db.calls).toHaveLength(0);
  });

  it("rejects a webhook with an invalid signature before querying the ledger", async () => {
    const db = createFakeDb();
    mockGetPooledDb.mockReturnValue(db);
    mockVerifySignature.mockResolvedValue(false);

    const response = await POST(request("invalid-signature"));

    expect(response.status).toBe(401);
    expect(mockVerifySignature).toHaveBeenCalled();
    expect(db.calls).toHaveLength(0);
  });
  it("credits the pool and position once for concurrent signed completions", async () => {
    const winner = createFakeDb();
    const loser = createFakeDb();
    const claimed = { id: "ledger-1", userId: "lender-1", amount: "25.1234567", metadata: { poolId: "pool-1" } };
    winner.queue([claimed])
      .queue([{ id: "pool-1" }])
      .queue([]) // No active position.
      .queue([{ id: "position-1" }])
      .queue([]);
    loser.queue([]).queue([{ id: claimed.id }]); // The database no longer matches status = pending.

    // Wait for both requests to enter a transaction before producing the
    // results of PostgreSQL's competing guarded UPDATE ... RETURNING queries.
    let arrivals = 0;
    let release!: () => void;
    const concurrent = new Promise<void>((resolve) => { release = resolve; });
    const transaction = vi.fn(async (callback) => {
      const tx = arrivals++ === 0 ? winner : loser;
      if (arrivals === 2) release();
      await concurrent;
      return callback(tx);
    });
    mockGetPooledDb.mockReturnValue({ transaction });
    mockVerifySignature.mockResolvedValue(true);

    const responses = await Promise.all([POST(request("valid")), POST(request("valid"))]);
    expect(responses.map(({ status }) => status)).toEqual([200, 200]);
    const bodies = await Promise.all(responses.map((response) => response.json()));
    expect(bodies).toContainEqual({ success: true, message: "Transaction already processed" });
    expect(transaction).toHaveBeenCalledTimes(2);

    for (const db of [winner, loser]) {
      expect(db.calls.slice(0, 4).map(({ method }) => method)).toEqual([
        "update", "set", "where", "returning",
      ]);
      expect(db.calls[0].args).toEqual([ledgerTransactions]);
      expect(db.calls[1].args).toEqual([expect.objectContaining({ status: "confirmed" })]);
      expect(db.calls[2].args).toEqual([[
        { column: ledgerTransactions.anchorTxId, value: "anchor-tx-1" },
        { column: ledgerTransactions.status, value: "pending" },
      ]]);
    }
    const writes = [...winner.calls, ...loser.calls]
      .filter(({ method }) => method === "update" || method === "insert")
      .map(({ args }) => args[0]);
    expect(writes.filter((table) => table === lendingPools)).toHaveLength(1);
    expect(writes.filter((table) => table === poolPositions)).toHaveLength(1);
    expect(winner.calls).toContainEqual({
      method: "values",
      args: [expect.objectContaining({ principalAmount: "25.1234567" })],
    });
  });

  it("fails the transaction when the pool update cannot complete", async () => {
    const db = createFakeDb();
    db.queue([{ id: "ledger-1", userId: "lender-1", amount: "25", metadata: { poolId: "missing" } }])
      .queue([]);
    const transaction = vi.spyOn(db, "transaction");
    mockGetPooledDb.mockReturnValue(db);
    mockVerifySignature.mockResolvedValue(true);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect((await POST(request("valid"))).status).toBe(500);
      await expect(transaction.mock.results[0].value).rejects.toThrow("pool no longer exists");
      expect(db.calls.some(({ method }) => method === "insert")).toBe(false);
    } finally {
      log.mockRestore();
    }
  });

});
