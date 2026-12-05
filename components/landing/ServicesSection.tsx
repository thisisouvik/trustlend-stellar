"use client";

import Image from "next/image";
import { Activity, Globe2, ShieldCheck, Zap } from "lucide-react";
import type { HighlightContent, MetricItem } from "@/types/landing";
import { CountUp } from "@/components/ui/stat-card";
import { SectionHeading } from "./SectionHeading";

interface ServicesSectionProps {
  metrics: MetricItem[];
  content: HighlightContent;
}

const CAPABILITIES = [
  {
    icon: Activity,
    title: "Behavior-first credit limits",
    body: "Verified repayment streaks and lending participation expand your borrowing capacity automatically.",
  },
  {
    icon: ShieldCheck,
    title: "Auditable Soroban contracts",
    body: "Escrow holds, collateral ratios, pro-rata default settlement, and multisig pauses live openly on-chain.",
  },
  {
    icon: Zap,
    title: "Sub-five-second finality",
    body: "Stellar settlement clears micro-loans and repayments for fractions of a cent without banking delays.",
  },
  {
    icon: Globe2,
    title: "Built beyond FICO borders",
    body: "Engineered for global contractors, freelancers, and local merchants locked out of legacy underwriting.",
  },
];

export function ServicesSection({ metrics, content }: ServicesSectionProps) {
  return (
    <section id="introduce" className="section-anchor border-b border-border bg-bg-subtle">
      <div className="crypto-container py-16 md:py-24">
        {/* Hairline metric strip */}
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border lg:grid-cols-4">
          {metrics.map((item) => (
            <div key={item.label} className="bg-surface px-6 py-5">
              <dt className="text-xs font-medium text-fg-muted">{item.label}</dt>
              <dd className="mt-2 font-display text-3xl font-bold tracking-tight text-fg sm:text-4xl">
                <CountUp value={item.value} />
              </dd>
            </div>
          ))}
        </dl>

        {/* Asymmetric architectural showcase: Protocol architecture asset + 2x2 hairline matrix */}
        <div className="mt-16 grid items-stretch gap-8 lg:grid-cols-[0.88fr_1.12fr]">
          <div className="flex flex-col justify-between rounded-lg border border-border bg-surface p-6 shadow-card">
            <div>
              <SectionHeading
                align="left"
                title={content.title}
                description={content.description}
              />
              <p className="mt-6 rounded-md border border-accent/30 bg-accent-soft px-4 py-3 text-sm font-medium text-accent-soft-fg">
                {content.callout}
              </p>
            </div>

            <div className="relative mt-6 aspect-[16/9] w-full overflow-hidden rounded-md border border-border bg-[#090B10]">
              <Image
                src="/assets/protocol-architecture.jpg"
                alt="TrustLend multi-layered sovereign credit settlement architecture"
                fill
                sizes="(max-width: 1024px) 100vw, 480px"
                className="object-cover object-center"
              />
            </div>
          </div>

          <div className="grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-2">
            {CAPABILITIES.map(({ icon: Icon, title, body }) => (
              <article
                key={title}
                className="flex flex-col justify-between bg-surface p-6 transition-colors hover:bg-surface-hover"
              >
                <div>
                  <span className="grid h-10 w-10 place-items-center rounded-md border border-border bg-surface-2 text-primary">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-5 font-display text-lg font-bold tracking-tight text-fg">
                    {title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-fg-muted">
                    {body}
                  </p>
                </div>
                <div className="mt-6 h-px w-8 bg-border-strong" aria-hidden="true" />
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
