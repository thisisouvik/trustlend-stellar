import type { SessionUser } from "@/lib/auth/session";
import { lenderNavLinks } from "@/lib/dashboard/lender-links";
import { WorkspaceFrame } from "./WorkspaceFrame";

interface Props {
  user: SessionUser;
  path: string;
  heading: string;
  metrics: { label: string; value: string }[];
}

export function LenderUnavailable({ user, path, heading, metrics }: Props) {
  return (
    <WorkspaceFrame
      roleLabel="Lender Dashboard"
      heading={heading}
      description="This section is temporarily unavailable."
      email={user.email}
      userName={user.fullName}
      metrics={metrics}
      currentPath={path}
      links={lenderNavLinks}
    >
      <article className="workspace-card" role="status">
        <p className="workspace-card-copy">We couldn’t load this data. You can retry or open another section.</p>
        <a className="workspace-nav-link" href={path}>Retry</a>
      </article>
    </WorkspaceFrame>
  );
}
