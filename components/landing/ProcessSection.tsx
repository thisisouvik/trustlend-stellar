"use client";

import type { StepItem } from "@/types/landing";
import { SectionHeading } from "./SectionHeading";

interface ProcessSectionProps {
  steps: StepItem[];
}

const TIERS = [
  { name: "None", min: "0", limit: "Base", tone: "bg-surface-2" },
  { name: "Beginner", min: "300", limit: "2x", tone: "bg-border-strong" },
  { name: "Silver", min: "500", limit: "4x", tone: "bg-info" },
  { name: "Gold", min: "700", limit: "7x", tone: "bg-accent" },
  { name: "Platinum", min: "850+", limit: "Max", tone: "bg-primary" },
];

export function ProcessSection({ steps }: ProcessSectionProps) {
  return (
    <section id="journey" className="section-anchor border-b border-border bg-bg-subtle">
      <div className="crypto-container grid items-start gap-12 py-16 md:py-24 lg:grid-cols-[0.82fr_1.18fr] lg:gap-14">
        <div className="lg:sticky lg:top-24">
          <SectionHeading
            align="left"
            title="Trust that compounds with every healthy cycle"
            description="From first wallet signature to higher borrowing lines, each verified repayment strengthens your on-chain tier without paperwork."
          />

          <div className="mt-8 overflow-hidden rounded-lg border border-border bg-surface shadow-card">
            <div className="flex items-center justify-between border-b border-border bg-surface-2 px-4 py-2.5">
              <span className="font-mono text-xs font-semibold text-fg">Credit Tier Brackets</span>
              <span className="font-mono text-[11px] text-fg-subtle">0 - 850+ pts</span>
            </div>
            <div className="grid grid-cols-5 gap-1 p-4 pb-2" aria-hidden="true">
              {TIERS.map((tier) => (
                <span key={tier.name} className={`h-2 rounded-sm ${tier.tone}`} />
              ))}
            </div>
            <dl className="grid grid-cols-5 gap-1 px-4 pb-4 pt-1 text-center">
              {TIERS.map((tier) => (
                <div key={tier.name}>
                  <dt className="font-mono text-[11px] font-semibold text-fg [font-variant-numeric:tabular-nums]">
                    {tier.min}
                  </dt>
                  <dd className="mt-0.5 text-[11px] text-fg-muted">{tier.name}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        <ol className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface shadow-card">
          {steps.map((step) => (
            <li
              key={step.step}
              className="flex items-start gap-5 p-6 transition-colors hover:bg-surface-hover"
            >
              <span
                className="grid h-9 w-9 shrink-0 place-items-center rounded-sm border border-border-strong bg-surface-2 font-mono text-xs font-bold text-primary"
                aria-hidden="true"
              >
                {step.step}
              </span>
              <div>
                <h3 className="font-display text-base font-bold tracking-tight text-fg sm:text-lg">
                  {step.title}
                </h3>
                <p className="mt-1.5 max-w-[60ch] text-sm leading-relaxed text-fg-muted">
                  {step.description}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
