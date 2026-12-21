import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { adminNavLinks } from "@/lib/dashboard/admin-links";
import { borrowerNavLinks } from "@/lib/dashboard/borrower-links";
import { lenderNavLinks } from "@/lib/dashboard/lender-links";
import AdminLoading from "@/app/dashboard/admin/loading";
import BorrowerLoading from "@/app/dashboard/borrower/loading";
import LenderLoading from "@/app/dashboard/lender/loading";
import PoolsLoading from "@/app/dashboard/lender/pools/loading";
import TreasuryLoading from "@/app/dashboard/treasury/loading";

const pathname = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ usePathname: pathname }));
vi.mock("@/components/dashboard/WorkspaceFrame", () => ({
  WorkspaceFrame: ({ currentPath, loading }: { currentPath: string; loading: boolean }) => (
    <main aria-busy={loading}>{currentPath}</main>
  ),
}));

const routes = [...adminNavLinks, ...borrowerNavLinks, ...lenderNavLinks]
  .filter(({ href }) => href.startsWith("/dashboard/"));

it.each(routes)("keeps $href selected during loading", ({ href }) => {
  pathname.mockReturnValue(href);
  const Loading = href.startsWith("/dashboard/admin") ? AdminLoading
    : href.startsWith("/dashboard/borrower") ? BorrowerLoading
    : href === "/dashboard/treasury" ? TreasuryLoading
    : href === "/dashboard/lender/pools" ? PoolsLoading
    : LenderLoading;
  expect(renderToStaticMarkup(<Loading />)).toBe(`<main aria-busy="true">${href}</main>`);
});
