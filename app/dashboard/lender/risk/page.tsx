import { WorkspaceFrame } from "@/components/dashboard/WorkspaceFrame";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { lenderSummary, readSection } from "@/lib/dashboard/lender-data";
import { LenderUnavailable } from "@/components/dashboard/LenderUnavailable";
import { lenderNavLinks } from "@/lib/dashboard/lender-links";
import { asc } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { loans as loansTable } from "@/lib/db/schema";
import { formatDateUtc } from "@/lib/utils/formatting";

export default async function LenderRiskPage() {
  const { user } = await requireAuthenticatedUser("lender");
  const metrics = await lenderSummary(user.id);

  const db = getDb();
  const loans = db && await readSection("risk", db.select({
    id: loansTable.id,
    status: loansTable.status,
    principalAmount: loansTable.principalAmount,
    dueAt: loansTable.dueAt,
  }).from(loansTable).orderBy(asc(loansTable.dueAt)).limit(12));
  if (!loans) return <LenderUnavailable user={user} path="/dashboard/lender/risk" heading="Risk Monitor" metrics={metrics} />;

  return (
    <WorkspaceFrame
      roleLabel="Lender Dashboard"
      heading="Risk Monitor"
      description="Monitor loan maturity and defaults to keep portfolio risk within target bounds."
      email={user.email ?? null}
      userName={user.fullName}
      metrics={metrics}
      currentPath="/dashboard/lender/risk"
      links={lenderNavLinks}
    >
      <div className="workspace-table-wrap">
        <table className="workspace-table" aria-label="Risk monitor loans table">
          <thead>
            <tr>
              <th>Loan</th>
              <th>Status</th>
              <th>Principal</th>
              <th>Due date</th>
            </tr>
          </thead>
          <tbody>
            {loans.length === 0 ? (
              <tr>
                <td colSpan={4} className="workspace-empty-row">No loan risk data available yet.</td>
              </tr>
            ) : (
              loans.map((loan) => (
                <tr key={String(loan.id)}>
                  <td>{String(loan.id).slice(0, 8)}</td>
                  <td>{String(loan.status)}</td>
                  <td>{Number(loan.principalAmount ?? 0).toFixed(2)}</td>
                  <td>{loan.dueAt ? formatDateUtc(loan.dueAt) : "-"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </WorkspaceFrame>
  );
}
