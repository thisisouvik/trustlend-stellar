import { DashboardCard, DetailHeader } from "../Capitalio";
import { formatCurrency } from "@/lib/utils/formatting";
import { Activity, Banknote, Users } from "lucide-react";

interface OverviewProps {
  activeUsers: number;
  totalUsers: number;
  borrowersCount: number;
  lendersCount: number;
  loanCount: number;
  sanctionedAmount: number;
  repaidAmount: number;
  txToday: number;
  txWeekly: number;
  txMonthly: number;
  txAllTime: number;
}

function Breakdown({ rows }: { rows: [string, string | number, string?][] }) {
  return (
    <dl className="mt-4 grid gap-3 text-sm">
      {rows.map(([label, value, color]) => (
        <div key={label} className="flex flex-wrap justify-between gap-1">
          <dt className="flex items-center gap-2 text-fg-muted">
            {color && <span className="size-2 rounded-full" style={{ background: color }} />}
            {label}
          </dt>
          <dd className="font-semibold tabular-nums [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

// Capitalio allocation chart, drawn from the existing platform-wide role counts.
export function AdminOverview(props: OverviewProps) {
  const { borrowersCount, lendersCount, totalUsers } = props;
  const total = Math.max(totalUsers, borrowersCount + lendersCount);
  const borrowers = total ? (borrowersCount / total) * 100 : 0;
  const members = total ? ((borrowersCount + lendersCount) / total) * 100 : 0;

  return (
    <section className="workspace-grid workspace-grid--three" aria-label="Platform activity">
      <DashboardCard>
        <DetailHeader title="Users & access">
          <Users size={19} className="text-primary" />
        </DetailHeader>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <div
            className="grid size-24 place-items-center rounded-full"
            aria-hidden="true"
            style={{
              background: `conic-gradient(var(--primary) ${borrowers}%, var(--accent) 0 ${members}%, var(--border) 0)`,
            }}
          >
            <div className="grid size-[74%] place-items-center rounded-full bg-surface">
              <Users className="text-fg-muted" />
            </div>
          </div>
          <div className="min-w-0 flex-1 text-sm">
            <span className="text-fg-muted">Total users</span>
            <p className="break-words font-display text-xl font-bold">{totalUsers}</p>
            <p className="text-xs text-fg-muted">Active now · {props.activeUsers}</p>
          </div>
        </div>
        <Breakdown
          rows={[
            ["Borrowers", borrowersCount, "var(--primary)"],
            ["Lenders", lendersCount, "var(--accent)"],
            ["Other roles", total - borrowersCount - lendersCount, "var(--border)"],
          ]}
        />
      </DashboardCard>
      <DashboardCard>
        <DetailHeader title="Loan economy">
          <Banknote size={19} className="text-primary" />
        </DetailHeader>
        <p className="mt-4 text-sm text-fg-muted">Loans sanctioned</p>
        <p className="font-display text-3xl font-bold tabular-nums">{props.loanCount}</p>
        <div className="mt-5 border-t border-border">
          <Breakdown
            rows={[
              ["Amount sanctioned", formatCurrency(props.sanctionedAmount)],
              ["Amount repaid", formatCurrency(props.repaidAmount)],
            ]}
          />
        </div>
      </DashboardCard>
      <DashboardCard>
        <DetailHeader title="Transaction flow">
          <Activity size={19} className="text-primary" />
        </DetailHeader>
        <p className="mt-4 text-sm text-fg-muted">All-time</p>
        <p className="break-words font-display text-2xl font-bold tabular-nums">
          {formatCurrency(props.txAllTime)}
        </p>
        <div className="mt-5 border-t border-border">
          <Breakdown
            rows={[
              ["Today", formatCurrency(props.txToday)],
              ["Weekly", formatCurrency(props.txWeekly)],
              ["Monthly", formatCurrency(props.txMonthly)],
            ]}
          />
        </div>
      </DashboardCard>
    </section>
  );
}
