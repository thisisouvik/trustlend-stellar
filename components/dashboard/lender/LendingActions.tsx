import Link from "next/link";
import { ArrowUpRight, Landmark, Store } from "lucide-react";
import { DashboardCard, DetailHeader } from "../Capitalio";

interface LendingActionsProps {
  openLoans: number;
  positions: number;
  activePositions?: number;
  deployed: string;
  earnings: string;
  positive: boolean | null;
}

export function LendingActions({
  openLoans,
  positions,
  activePositions,
  deployed,
  earnings,
  positive,
}: LendingActionsProps) {
  const actions = [
    {
      href: "/dashboard/lender/marketplace",
      icon: Store,
      title: "Loan Marketplace",
      count: openLoans > 0 ? openLoans + " open" : null,
      copy: "Fund requests with Varial or Albedo. XLM goes directly to the borrower’s Stellar wallet and you earn interest on repayment.",
    },
    {
      href: "/dashboard/lender/pools",
      icon: Landmark,
      title: "Pool Investment",
      count: positions > 0 ? positions + (positions === 1 ? " position" : " positions") : null,
      copy: "Deposit XLM into a lending pool to earn interest. The pool automatically funds matching borrower requests.",
    },
  ];
  return (
    <section className="workspace-grid workspace-grid--two" aria-label="Lending">
      <DashboardCard>
        <DetailHeader title="Investment summary" />
        <dl className="mt-4 grid gap-4">
          <div>
            <dt className="text-sm text-fg-muted">Total deployed</dt>
            <dd className="break-words font-display text-2xl font-bold tabular-nums">{deployed}</dd>
            {activePositions !== undefined && (
              <dd className="text-xs text-fg-muted">
                {activePositions} active position{activePositions !== 1 ? "s" : ""}
              </dd>
            )}
          </div>
          <div className="border-t border-border pt-4">
            <dt className="text-sm text-fg-muted">Net earnings</dt>
            <dd
              className={`break-words font-display text-2xl font-bold tabular-nums ${positive === null ? "text-fg-muted" : positive ? "text-success-soft-fg" : "text-danger"}`}
            >
              {earnings}
            </dd>
            <dd className="text-xs text-fg-muted">Total accumulated interest</dd>
          </div>
        </dl>
      </DashboardCard>
      <div>
        {actions.map(({ href, icon: Icon, title, count, copy }) => (
          <Link
            key={href}
            href={href}
            className="workspace-card group flex flex-1 items-start gap-3 transition-colors hover:border-primary"
          >
            <span className="rounded-xl bg-primary-soft p-2 text-primary">
              <Icon size={19} />
            </span>
            <div className="flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display font-bold">{title}</h2>
                {count && (
                  <span className="rounded-full bg-primary-soft px-2 py-1 text-xs text-primary-soft-fg">
                    {count}
                  </span>
                )}
              </div>
              <p className="workspace-card-copy">{copy}</p>
            </div>
            <ArrowUpRight size={17} className="text-fg-muted group-hover:text-primary" />
          </Link>
        ))}
      </div>
    </section>
  );
}
