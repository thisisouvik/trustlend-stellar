import { WorkspaceFrame } from "@/components/dashboard/WorkspaceFrame";
import { adminNavLinks } from "@/lib/dashboard/admin-links";
import { requireTradeVaultAdmin } from "@/lib/auth/session";
import { getAdminDashboardMetrics, presentAdminMetrics } from "@/lib/dashboard/metrics";
import { getDb } from "@/lib/db/client";
import { fetchAdminDashboardPools } from "@/lib/db/pools";
import { decodeKeysetCursor } from "@/lib/db/pagination";
import { PageLinks } from "../PageLinks";
import AdminPoolsClient from "./pools-client";

export default async function AdminPoolsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user } = await requireTradeVaultAdmin();
  const metrics = await getAdminDashboardMetrics();
  const db = getDb();

  if (!db) {
    throw new Error("Database service unavailable");
  }

  const params = await searchParams;
  const poolsCursor = typeof params?.poolsCursor === "string" ? params.poolsCursor : undefined;
  const pendingCursor = typeof params?.pendingCursor === "string" ? params.pendingCursor : undefined;
  const cursors = {
    poolsCursor: decodeKeysetCursor(poolsCursor, { kind: "timestamp", by: "created_at", dir: "desc" })
      ? poolsCursor : undefined,
    pendingCursor: decodeKeysetCursor(pendingCursor, { kind: "timestamp", by: "requested_at", dir: "asc" })
      ? pendingCursor : undefined,
  };
  const { pools, pendingLoans, nextPoolsCursor, nextPendingCursor } = await fetchAdminDashboardPools(db, cursors);

  return (
    <WorkspaceFrame
      roleLabel="Trade Vault Admin"
      heading="Pool Management"
      description="Create lending pools, approve borrower loans, and run auto-matching to deploy capital efficiently."
      email={user.email ?? null}
      userName={String(user.fullName ?? "Admin")}
      metrics={presentAdminMetrics(metrics)}
      links={[...adminNavLinks]}
      currentPath="/dashboard/admin/pools"
      showProfileAlert={false}
    >
      <AdminPoolsClient
        pools={pools}
        pendingLoans={pendingLoans}
        poolLinks={
          <PageLinks
            path="/dashboard/admin/pools"
            cursors={cursors}
            name="poolsCursor"
            next={nextPoolsCursor}
            firstLabel="Newest pools"
            nextLabel="Older pools"
          />
        }
        pendingLinks={
          <PageLinks
            path="/dashboard/admin/pools"
            cursors={cursors}
            name="pendingCursor"
            next={nextPendingCursor}
            firstLabel="Oldest requests"
            nextLabel="Newer requests"
          />
        }
      />
    </WorkspaceFrame>
  );
}
