"use client";

import { usePathname } from "next/navigation";
import { adminNavLinks } from "@/lib/dashboard/admin-links";
import { borrowerNavLinks } from "@/lib/dashboard/borrower-links";
import { lenderNavLinks } from "@/lib/dashboard/lender-links";
import { WorkspaceFrame } from "./WorkspaceFrame";

const workspaces = {
  borrower: { role: "Borrower", title: "Borrowing overview", links: borrowerNavLinks },
  lender: { role: "Lender", title: "Lending overview", links: lenderNavLinks },
  admin: { role: "Admin", title: "Platform overview", links: adminNavLinks },
};

export function LoadingCards({ title }: { title: string }) {
  return (
    <div className="workspace-stack">
      <div role="status" className="flex items-center gap-3 text-sm font-medium text-fg-muted">
        <span aria-hidden="true" className="size-4 rounded-full border-2 border-primary border-r-transparent motion-safe:animate-spin" />
        Loading {title}…
      </div>
      <div aria-hidden="true" className="grid gap-4 motion-safe:animate-pulse sm:grid-cols-3">
        {[0, 1, 2].map(i => (
          <div key={i} className="workspace-card space-y-4">
            <div className="h-3 w-1/2 rounded-full bg-surface-2" />
            <div className="h-6 w-2/3 rounded-md bg-surface-2" />
          </div>
        ))}
        <div className="workspace-card divide-y divide-border sm:col-span-3">
          {[0, 1, 2, 3].map(i => (
            <div key={i} className="flex items-center gap-4 py-4">
              <div className="size-9 rounded-xl bg-surface-2" />
              <div className="h-3 w-1/3 rounded-full bg-surface-2" />
              <div className="ml-auto h-3 w-1/5 rounded-full bg-surface-2" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// A role's loading boundary is shared by its overview and every nested page.
export default function DashboardLoading() {
  const pathname = usePathname();
  const workspace = Object.values(workspaces).find(({ links }) =>
    links.some(item => item.href === pathname),
  );
  if (!workspace) return <LoadingCards title="dashboard" />;

  const { role, title, links } = workspace;
  const heading = pathname === links[0].href
    ? title
    : links.find(item => item.href === pathname)?.label ?? role;

  return (
    <WorkspaceFrame
      roleLabel={role}
      heading={heading}
      description=""
      email={null}
      metrics={[]}
      currentPath={pathname}
      links={[...links]}
      loading
    >
      <LoadingCards title={heading} />
    </WorkspaceFrame>
  );
}
