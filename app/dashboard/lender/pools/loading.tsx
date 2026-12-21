import { LenderPoolsPageSkeleton } from "@/components/dashboard/PoolCardSkeleton";
import { lenderNavLinks } from "@/lib/dashboard/lender-links";
import { WorkspaceFrame } from "@/components/dashboard/WorkspaceFrame";

/**
 * Next.js automatically renders this file (via React Suspense) while
 * `LenderPoolsPage` is waiting for its async server-side data fetches
 * (database queries + Stellar Horizon balance).
 *
 * The result: users see a polished skeleton layout instantly on navigation
 * instead of a blank/delayed screen.
 */
export default function LenderPoolsLoading() {
  return (
    <WorkspaceFrame
      loading
      roleLabel="Lender Dashboard"
      heading="Pool Investment"
      description="Deposit XLM into a lending pool and earn passive APR. The pool auto-matches your capital to open borrower requests."
      email={null}
      userName={null}
      metrics={[
        { label: "Capital deployed", value: "—" },
        { label: "Interest earned", value: "—" },
        { label: "Active positions", value: "—" },
      ]}
      currentPath="/dashboard/lender/pools"
      profilePath="/dashboard/lender/profile"
      showProfileAlert={false}
      links={lenderNavLinks}
    >
      <LenderPoolsPageSkeleton />
    </WorkspaceFrame>
  );
}
