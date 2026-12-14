import { WorkspaceFrame } from "@/components/dashboard/WorkspaceFrame";
import { WalletCard } from "@/components/dashboard/WalletCard";
import { adminNavLinks } from "@/lib/dashboard/admin-links";
import { requireTradeVaultAdmin } from "@/lib/auth/session";
import {
  getAdminDashboardMetrics,
  presentAdminMetrics,
} from "@/lib/dashboard/metrics";
import { desc } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { fraudSignals, profiles as profilesTable, riskAssessments } from "@/lib/db/schema";

export default async function AdminSecurityPage() {
  const { user } = await requireTradeVaultAdmin();
  const metrics = await getAdminDashboardMetrics();
  const walletAddress = String(user.walletAddress ?? "") || null;
  const walletConnected = Boolean(walletAddress);

  const db = getDb();
  const [signalRows, assessmentRows, profileRows] = db
    ? await Promise.all([
        db
          .select({
            id: fraudSignals.id,
            user_id: fraudSignals.userId,
            signal_type: fraudSignals.signalType,
            severity: fraudSignals.severity,
            resolved: fraudSignals.resolved,
            created_at: fraudSignals.createdAt,
          })
          .from(fraudSignals)
          .orderBy(desc(fraudSignals.createdAt))
          .limit(40),
        db
          .select({
            id: riskAssessments.id,
            user_id: riskAssessments.userId,
            score: riskAssessments.score,
            decision: riskAssessments.decision,
            assessed_at: riskAssessments.assessedAt,
          })
          .from(riskAssessments)
          .orderBy(desc(riskAssessments.assessedAt))
          .limit(40),
        db
          .select({
            id: profilesTable.id,
            full_name: profilesTable.fullName,
            kyc_status: profilesTable.kycStatus,
            risk_status: profilesTable.riskStatus,
          })
          .from(profilesTable)
          .orderBy(desc(profilesTable.createdAt))
          .limit(120),
      ])
    : [[], [], []];

  const signals = signalRows.map((r) => ({ ...r, created_at: r.created_at.toISOString() }));
  const assessments = assessmentRows.map((r) => ({ ...r, assessed_at: r.assessed_at.toISOString() }));
  const profiles = profileRows;

  const maliciousIds = new Set(
    signals
      .filter((signal) => !signal.resolved && Number(signal.severity ?? 0) >= 4)
      .map((signal) => String(signal.user_id)),
  );

  const flaggedProfiles = profiles.filter((profile) => ["high", "blocked"].includes(String(profile.risk_status)));
  const pendingKycProfiles = profiles.filter((profile) => ["pending", "submitted", "rejected"].includes(String(profile.kyc_status)));
  flaggedProfiles.forEach((profile) => maliciousIds.add(String(profile.id)));

  return (
    <WorkspaceFrame
      roleLabel="Trade Vault Admin"
      heading="Security Center"
      description="Investigate fraud signals, manual-review decisions, and suspicious account behavior."
      email={user.email ?? null}
      userName={String(user.fullName ?? "Admin")}
      metrics={presentAdminMetrics(metrics)}
      links={[...adminNavLinks]}
      currentPath="/dashboard/admin/security"
      showProfileAlert={false}
      headerWidget={(
        <WalletCard
          address={walletAddress}
          available={0}
          inLoansOrPools={Number(flaggedProfiles.length)}
          pending={Number(maliciousIds.size)}
          inLoansLabel="Flagged"
          pendingLabel="Malicious indicators"
          compact
          inLoansIsCurrency={false}
          pendingIsCurrency={false}
        />
      )}
    >
      <div className="workspace-stack">
        {!walletConnected ? (
          <article className="workspace-card workspace-card--full">
            <h2 className="workspace-card-title">Wallet connection required</h2>
            <p className="workspace-card-copy">Connect wallet first to unlock security monitoring data.</p>
          </article>
        ) : (
          <>
            <section className="workspace-grid workspace-grid--two">
              <article className="workspace-card workspace-card--full">
                <h2 className="workspace-card-title">Security posture snapshot</h2>
                <ul className="workspace-list workspace-list--compact">
                  <li><span>Flagged accounts</span><strong>{flaggedProfiles.length}</strong></li>
                  <li><span>Malicious indicators</span><strong>{maliciousIds.size}</strong></li>
                  <li><span>Open fraud signals</span><strong>{signals.filter((signal) => !signal.resolved).length}</strong></li>
                  <li><span>KYC incomplete</span><strong>{pendingKycProfiles.length}</strong></li>
                </ul>
              </article>

              <article className="workspace-card workspace-card--full">
                <h2 className="workspace-card-title">Pre-Flight Security Checklist</h2>
                <ul className="workspace-list workspace-list--compact">
                  <li style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    {walletConnected ? "✅" : "❌"} <span style={{ opacity: walletConnected ? 1 : 0.7 }}>Treasury Wallet Connected</span>
                  </li>
                  <li style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    {maliciousIds.size === 0 ? "✅" : "⚠️"} <span style={{ opacity: maliciousIds.size === 0 ? 1 : 0.7 }}>No Active Malicious Indicators</span>
                  </li>
                  <li style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    {signals.filter(s => !s.resolved).length === 0 ? "✅" : "⚠️"} <span style={{ opacity: signals.filter(s => !s.resolved).length === 0 ? 1 : 0.7 }}>All Fraud Signals Resolved</span>
                  </li>
                  <li style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    {pendingKycProfiles.length === 0 ? "✅" : "⚠️"} <span style={{ opacity: pendingKycProfiles.length === 0 ? 1 : 0.7 }}>KYC Queue Cleared</span>
                  </li>
                </ul>
              </article>
            </section>

            <section className="workspace-grid workspace-grid--two">
              <article className="workspace-card workspace-card--full">
                <h2 className="workspace-card-title">Recent fraud signals</h2>
                <ul className="workspace-list">
                  {signals.length === 0 ? (
                    <li>No fraud signals logged.</li>
                  ) : (
                    signals.map((signal) => (
                      <li key={String(signal.id)}>
                        {String(signal.signal_type)} | severity {String(signal.severity)} | user {String(signal.user_id).slice(0, 8)} | {signal.resolved ? "resolved" : "open"}
                      </li>
                    ))
                  )}
                </ul>
              </article>

              <article className="workspace-card workspace-card--full">
                <h2 className="workspace-card-title">Latest risk assessments</h2>
                <ul className="workspace-list">
                  {assessments.length === 0 ? (
                    <li>No risk assessments logged.</li>
                  ) : (
                    assessments.map((assessment) => (
                      <li key={String(assessment.id)}>
                        user {String(assessment.user_id).slice(0, 8)} | score {String(assessment.score)} | decision {String(assessment.decision)}
                      </li>
                    ))
                  )}
                </ul>
              </article>
            </section>
          </>
        )}
      </div>
    </WorkspaceFrame>
  );
}
