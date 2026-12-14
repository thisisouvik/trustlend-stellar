import { TreasuryDashboard } from "@/components/dashboard/TreasuryDashboard";
import { WorkspaceFrame } from "@/components/dashboard/WorkspaceFrame";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { adminNavLinks } from "@/lib/dashboard/admin-links";
import { borrowerNavLinks } from "@/lib/dashboard/borrower-links";
import { lenderNavLinks } from "@/lib/dashboard/lender-links";

export default async function TreasuryPage() {
  const { user } = await requireAuthenticatedUser();
  const path = "/dashboard/treasury";
  const nav =
    user.role === "admin" ? adminNavLinks : user.role === "lender" ? lenderNavLinks : borrowerNavLinks;
  const links = nav.some((item) => item.href === path)
    ? [...nav]
    : [...nav, { href: path, label: "Treasury Strategy" }];

  return (
    <WorkspaceFrame
      roleLabel={user.role === "admin" ? "Admin" : user.role === "lender" ? "Lender" : "Borrower"}
      heading="Treasury strategy"
      description="Review balances, distributions and multisignature proposals."
      email={user.email}
      userName={user.fullName}
      links={links}
      metrics={[]}
      currentPath={path}
    >
      <TreasuryDashboard />
    </WorkspaceFrame>
  );
}
