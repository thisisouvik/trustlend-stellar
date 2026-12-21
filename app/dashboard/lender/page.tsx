import { LendingActions } from "@/components/dashboard/LendingActions";
import { WorkspaceFrame } from "@/components/dashboard/WorkspaceFrame";
import { WalletCard } from "@/components/dashboard/WalletCard";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import {
  getLenderDashboardMetrics,
  presentLenderMetrics,
} from "@/lib/dashboard/metrics";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { metaString } from "@/lib/db/metadata";
import { ledgerTransactions, loanRepayments, loans as loansTable, poolPositions, profiles } from "@/lib/db/schema";
import { formatCurrency } from "@/lib/utils/formatting";
import { lenderNavLinks } from "@/lib/dashboard/lender-links";
import { LenderUtilizationChart } from "@/components/dashboard/LenderUtilizationChart";
import Link from "next/link";

// Only optional reads belong here. Authentication and redirects must propagate.
async function readSection<T>(section: string, query: PromiseLike<T>): Promise<T | null> {
  try {
    return await query;
  } catch (error) {
    // Drizzle error messages can include query parameters and account details.
    const cause = error instanceof Error ? error.cause : undefined;
    const code = cause && typeof cause === "object" && "code" in cause ? cause.code : null;
    console.error("[lender] unavailable", section,
      typeof code === "string" && /^[A-Z0-9]{5}$/.test(code) ? code : "unknown");
    return null;
  }
}

export default async function LenderHomePage() {
  const { user } = await requireAuthenticatedUser("lender");
  const walletAddress =
    String(user.walletAddress ?? "") || null;
  const db = getDb();

  const [positionRows, profileRows, fundingRows, countRows, metrics] = db
    ? await Promise.all([
        readSection("pool deposits", db
          .select({
            id: poolPositions.id,
            poolId: poolPositions.poolId,
            status: poolPositions.status,
            principalAmount: poolPositions.principalAmount,
            earnedInterest: poolPositions.earnedInterest,
          })
          .from(poolPositions)
          .where(eq(poolPositions.lenderId, user.id))
          .orderBy(desc(poolPositions.createdAt))
          .limit(5)),
        readSection("verification status", db.select({ kycStatus: profiles.kycStatus })
          .from(profiles).where(eq(profiles.id, user.id)).limit(1)),
        readSection("direct loans", db
          .select({
            id: ledgerTransactions.id,
            ref_id: ledgerTransactions.refId,
            amount: ledgerTransactions.amount,
            metadata: ledgerTransactions.metadata,
            status: loansTable.status,
            repaidAmount: loansTable.repaidAmount,
          })
          .from(ledgerTransactions)
          .leftJoin(loansTable, eq(loansTable.id, ledgerTransactions.refId))
          .where(and(eq(ledgerTransactions.userId, user.id), eq(ledgerTransactions.refType, "loan_fund")))
          .orderBy(desc(ledgerTransactions.createdAt), desc(ledgerTransactions.id))
          .limit(20)),
        readSection("open loan count", db
          .select({ count: sql<number>`count(*)::int` })
          .from(loansTable)
          .where(inArray(loansTable.status, ["requested", "approved"]))),
        readSection("investment totals", getLenderDashboardMetrics(user.id, { throwOnError: true })),
      ])
    : [null, null, null, null, null];

  const positions = positionRows ?? [];
  const p2pInvestments = fundingRows ?? [];
  const openLoanCount = countRows?.[0]?.count ?? 0;

  // Repayment ledger references point to payments, while funding references point to loans.
  const repaidIds = p2pInvestments.flatMap((tx) => tx.status === "repaid" && tx.ref_id ? [tx.ref_id] : []);
  const repayments = db && repaidIds.length
    ? await readSection("repayment links", db
        .selectDistinctOn([loanRepayments.loanId], {
          loanId: loanRepayments.loanId,
          txRef: loanRepayments.txRef,
          metadata: ledgerTransactions.metadata,
        })
        .from(loanRepayments)
        .leftJoin(ledgerTransactions, and(
          eq(ledgerTransactions.refType, "loan_repay"),
          eq(ledgerTransactions.refId, loanRepayments.id),
        ))
        .where(inArray(loanRepayments.loanId, repaidIds))
        .orderBy(loanRepayments.loanId, desc(loanRepayments.paidAt), desc(loanRepayments.id), desc(ledgerTransactions.id))
        .limit(repaidIds.length))
    : [];
  const repayMap = new Map((repayments ?? []).map((r) => [r.loanId, r.txRef || metaString(r.metadata, "txHash")]));
  const unavailable = [
    !metrics && "investment totals",
    !positionRows && "pool deposits",
    !profileRows && "verification status",
    !fundingRows && "direct loans",
    !countRows && "open loan count",
    !repayments && "repayment links",
  ].filter(Boolean);

  return (
    <WorkspaceFrame
      roleLabel="Lender Dashboard"
      heading="Lending overview"
      description="Manage your positions, earnings and loan funding."
      email={user.email ?? null}
      userName={user.fullName ?? ""}
      metrics={metrics ? presentLenderMetrics(metrics) : []}
      headerWidget={
        metrics && <WalletCard
          address={walletAddress}
          available={0}
          inLoansOrPools={metrics.deployedCapital}
          pending={metrics.totalEarnings}
          inLoansLabel="Deployed"
          pendingLabel="Total Profit Earned"
          compact
        />
      }
      currentPath="/dashboard/lender"
      profilePath="/dashboard/lender/profile"
      showProfileAlert={false}
      links={lenderNavLinks}
    >
      <div className="workspace-stack">
        {unavailable.length > 0 && (
          <p role="status" className="workspace-card">
            Temporarily unavailable: {unavailable.join(", ")}.{" "}
            <a className="underline" href="/dashboard/lender">Retry</a>
          </p>
        )}
        <LendingActions
          openLoans={openLoanCount}
          positions={positions.length}
          activePositions={metrics?.activePositions}
          deployed={metrics ? formatCurrency(metrics.deployedCapital) : "Unavailable"}
          earnings={metrics ? formatCurrency(metrics.totalEarnings) : "Unavailable"}
          positive={metrics ? metrics.totalEarnings >= 0 : null}
        />

        <section className="workspace-grid workspace-grid--full">
          <LenderUtilizationChart range="30d" />
        </section>

        {/* ── Recent positions ────────────────────────────────────── */}
        <section style={{ display: "grid", gap: "1.5rem" }}>
          {positions.length > 0 && (
            <article className="workspace-card workspace-card--full">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "0.75rem",
                }}
              >
                <h2 className="workspace-card-title" style={{ margin: 0 }}>
                  Recent Pool Deposits
                </h2>
                <Link
                  href="/dashboard/lender/pools"
                  className="workspace-nav-link"
                  style={{ fontSize: "0.83rem" }}
                >
                  View all →
                </Link>
              </div>
              <div className="workspace-table-wrap">
                <table className="workspace-table">
                  <thead>
                    <tr>
                      <th>Pool ID</th>
                      <th>Status</th>
                      <th>Your Capital</th>
                      <th>Earned</th>
                    </tr>
                  </thead>
                  <tbody>
                    {positions.map((pos) => (
                      <tr key={String(pos.id)}>
                        <td
                          style={{
                            fontFamily: "monospace",
                            fontSize: "0.82rem",
                          }}
                        >
                          {String(pos.poolId).slice(0, 8)}
                        </td>
                        <td>
                          <span
                            style={{
                              padding: "0.15rem 0.5rem",
                              borderRadius: "9999px",
                              fontSize: "0.75rem",
                              fontWeight: 600,
                              background:
                                pos.status === "active"
                                  ? "color-mix(in srgb, var(--accent) 12%, transparent)"
                                  : "color-mix(in srgb, var(--danger) 12%, transparent)",
                              color:
                                pos.status === "active" ? "var(--accent)" : "var(--danger)",
                            }}
                          >
                            {String(pos.status ?? "active").toUpperCase()}
                          </span>
                        </td>
                        <td>
                          <strong>
                            {formatCurrency(Number(pos.principalAmount ?? 0))}
                          </strong>
                        </td>
                        <td style={{ color: "var(--accent)" }}>
                            {formatCurrency(Number(pos.earnedInterest ?? 0))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>
          )}

          {p2pInvestments.length > 0 && (
            <article className="workspace-card workspace-card--full">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "0.75rem",
                }}
              >
                <h2 className="workspace-card-title" style={{ margin: 0 }}>
                  Recent Direct P2P Loans
                </h2>
                <Link
                  href="/dashboard/lender/history"
                  className="workspace-nav-link"
                  style={{ fontSize: "0.83rem" }}
                >
                  View history →
                </Link>
              </div>
              <div className="workspace-table-wrap">
                <table className="workspace-table">
                  <thead>
                    <tr>
                      <th>Loan ID</th>
                      <th>Deployed</th>
                      <th>Status</th>
                      <th>Profit Earned</th>
                      <th>Verification</th>
                    </tr>
                  </thead>
                  <tbody>
                    {p2pInvestments.map((tx) => {
                      const fundTxHash = metaString(tx.metadata, "txHash");

                      const rawStatus = tx.status ?? "processing";
                      const repaid = Number(tx.repaidAmount ?? 0);
                      const profit = Math.max(0, repaid - Number(tx.amount));
                      const isRepaid = rawStatus === "repaid";
                      const isDefaulted = rawStatus === "defaulted";
                      const isProcessing = rawStatus === "processing";
                      const stColor = isRepaid
                        ? "var(--primary-muted)"
                        : isDefaulted
                          ? "var(--danger)"
                          : isProcessing
                            ? "var(--fg-muted)"
                            : "var(--accent)";
                      const stBg = isRepaid
                        ? "color-mix(in srgb, var(--primary) 12%, transparent)"
                        : isDefaulted
                          ? "color-mix(in srgb, var(--danger) 12%, transparent)"
                          : isProcessing
                            ? "color-mix(in srgb, var(--fg-muted) 12%, transparent)"
                            : "color-mix(in srgb, var(--accent) 12%, transparent)";

                      const repaymentHash = repayMap.get(tx.ref_id ?? "");
                      const finalTxHash = repaymentHash || fundTxHash;

                      return (
                        <tr key={String(tx.id)}>
                          <td
                            style={{
                              fontFamily: "monospace",
                              fontSize: "0.82rem",
                            }}
                          >
                            {String(tx.ref_id).slice(0, 8)}
                          </td>
                          <td>
                            <strong>
                              {formatCurrency(Number(tx.amount ?? 0))}
                            </strong>
                          </td>
                          <td>
                            <span
                              style={{
                                padding: "0.15rem 0.5rem",
                                borderRadius: "9999px",
                                fontSize: "0.75rem",
                                fontWeight: 600,
                                background: stBg,
                                color: stColor,
                              }}
                            >
                              {String(rawStatus).toUpperCase()}
                            </span>
                          </td>
                          <td
                            style={{
                              color: profit > 0 ? "var(--accent)" : "var(--fg-subtle)",
                              fontWeight: profit > 0 ? 700 : 400,
                            }}
                          >
                            {profit > 0
                              ? `+${profit.toFixed(4)} XLM`
                              : "0.00 XLM"}
                          </td>
                          <td>
                            {finalTxHash ? (
                              <a
                                href={`https://stellar.expert/explorer/testnet/tx/${finalTxHash}`}
                                target="_blank"
                                rel="noreferrer"
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "0.3rem",
                                  padding: "0.25rem 0.6rem",
                                  borderRadius: "0.4rem",
                                  background: "color-mix(in srgb, var(--primary) 10%, transparent)",
                                  border: "1px solid color-mix(in srgb, var(--primary) 25%, transparent)",
                                  fontSize: "0.72rem",
                                  fontWeight: 700,
                                  color: "var(--primary)",
                                  textDecoration: "none",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                ✅ Verify {repaymentHash ? "Repayment" : "Funding"} ↗
                              </a>
                            ) : (
                              <span
                                style={{ fontSize: "0.7rem", color: "var(--fg-subtle)" }}
                              >
                                Off-chain
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </article>
          )}
        </section>

        {/* ── KYC warning ─────────────────────────────────────────── */}
        {profileRows && profileRows[0]?.kycStatus !== "verified" && (
          <article
            className="workspace-card workspace-card--full"
            style={{
              border: "1px solid color-mix(in srgb, var(--warning) 30%, transparent)",
              background: "color-mix(in srgb, var(--warning) 5%, transparent)",
            }}
          >
            <h2 className="workspace-card-title">KYC not verified</h2>
            <p className="workspace-card-copy">
              Complete your KYC verification to unlock loan funding. Lenders
              must be verified before deploying capital.
            </p>
            <Link
              href="/dashboard/lender/profile"
              className="workspace-nav-link"
              style={{ display: "inline-block", marginTop: "0.75rem" }}
            >
              Complete KYC →
            </Link>
          </article>
        )}
      </div>
    </WorkspaceFrame>
  );
}
