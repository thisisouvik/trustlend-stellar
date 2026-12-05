"use client";

import { ExternalLink, FileCheck2, Link2, ShieldCheck, Unlock } from "lucide-react";
import type { TrustBadge } from "@/types/landing";
import { SectionHeading } from "./SectionHeading";

interface TrustBadgesSectionProps {
  badges: TrustBadge[];
}

const ICONS = {
  shield: ShieldCheck,
  verified: FileCheck2,
  openSource: Unlock,
  chain: Link2,
} as const;

export function TrustBadgesSection({ badges }: TrustBadgesSectionProps) {
  if (badges.length === 0) return null;

  return (
    <section id="security" className="section-anchor border-b border-border bg-bg">
      <div className="crypto-container py-16 md:py-24">
        <SectionHeading
          title="Verifiable, not just promised"
          description="Every operational claim links directly to inspectable source code, CI/CD security runs, or on-chain Stellar contracts."
        />

        <ul className="mt-12 grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
          {badges.map((badge) => {
            const Icon = ICONS[badge.icon];
            return (
              <li key={badge.label} className="bg-surface">
                <a
                  href={badge.href}
                  target={badge.external ? "_blank" : undefined}
                  rel={badge.external ? "noreferrer" : undefined}
                  className="group flex h-full flex-col p-6 transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <span className="grid h-10 w-10 place-items-center rounded-md border border-accent/30 bg-accent-soft text-accent-soft-fg">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="mt-5 flex items-center gap-1.5 font-display text-sm font-bold text-fg group-hover:text-primary">
                    {badge.label}
                    {badge.external && <ExternalLink className="h-3.5 w-3.5 text-fg-subtle" aria-hidden="true" />}
                  </span>
                  <span className="mt-2 text-sm leading-relaxed text-fg-muted">{badge.detail}</span>
                </a>
              </li>
            );
          })}
        </ul>

        <p className="mt-6 text-center font-mono text-xs text-fg-subtle">
          Operating on Stellar Testnet · Open-source smart contracts audited continuously via Clippy, Tarpaulin, Proptest & CodeQL.
        </p>
      </div>
    </section>
  );
}
