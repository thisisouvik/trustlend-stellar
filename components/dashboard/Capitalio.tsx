// Adapted from Watermelon UI's Capitalio dashboard for TrustLend's theme.
import { cn } from "@/components/ui/cn";

export function DashboardCard({ children, className }: { children: React.ReactNode; className?: string }) {
  return <article className={cn("workspace-card", className)}>{children}</article>;
}

export function DetailHeader({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 flex-1">
        <h2 className="workspace-card-title">{title}</h2>
        {subtitle ? <div className="workspace-card-copy">{subtitle}</div> : null}
      </div>
      {children ? (
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">{children}</div>
      ) : null}
    </div>
  );
}
