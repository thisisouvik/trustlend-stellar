"use client";

import Image from "next/image";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Check, ShieldCheck, TrendingUp, Wallet } from "lucide-react";
import type { HeroContent } from "@/types/landing";
import { buttonClasses } from "@/components/ui/button";
import { CountUp } from "@/components/ui/stat-card";
import { EASE_OUT } from "@/lib/motion";

interface HeroSectionProps {
  content: HeroContent;
  isAuthenticated?: boolean;
}

export function HeroSection({ content, isAuthenticated = false }: HeroSectionProps) {
  const reduce = useReducedMotion();

  return (
    <section id="home" className="section-anchor relative border-b border-border bg-bg">
      {/* Crisp structural architectural grid without blur orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.45] dark:opacity-[0.22]"
        style={{
          backgroundImage:
            "linear-gradient(to right, var(--border) 1px, transparent 1px), linear-gradient(to bottom, var(--border) 1px, transparent 1px)",
          backgroundSize: "64px 64px",
          maskImage: "linear-gradient(to bottom, black 55%, transparent 100%)",
          WebkitMaskImage: "linear-gradient(to bottom, black 55%, transparent 100%)",
        }}
      />

      <div className="crypto-container relative grid items-center gap-12 py-14 md:py-20 lg:grid-cols-[1.08fr_0.92fr] lg:gap-14">
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: EASE_OUT }}
          className="max-w-2xl"
        >
          <div className="mb-5 flex items-center gap-3">
            <span className="h-0.5 w-8 bg-primary" aria-hidden="true" />
            <span className="font-mono text-xs font-medium text-fg-muted">
              Soroban Protocol · Non-Custodial Credit
            </span>
          </div>

          <h1 className="font-display text-4xl font-bold leading-[1.02] tracking-[-0.035em] text-fg sm:text-5xl lg:text-[3.75rem]">
            {content.titleMain}{" "}
            <span className="text-primary">{content.titleAccent}</span>
          </h1>

          <p className="mt-6 max-w-[60ch] text-base leading-relaxed text-fg-muted sm:text-lg">
            {content.description}
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href={isAuthenticated ? "/dashboard" : "/auth"} className={buttonClasses({ size: "lg" })}>
              {isAuthenticated ? "Open dashboard" : "Get started"}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <a href="#how-it-works" className={buttonClasses({ size: "lg", variant: "outline" })}>
              See how it works
            </a>
          </div>

          <dl className="mt-10 grid grid-cols-1 gap-px overflow-hidden rounded-md border border-border bg-border sm:grid-cols-3">
            {[
              { icon: Wallet, title: "Wallet sign-in", detail: "SEP-0010 challenge, zero passwords" },
              { icon: ShieldCheck, title: "Verified contracts", detail: "Atomic escrow and vault custody" },
              { icon: TrendingUp, title: "Behavior score", detail: "Limits scale on every repayment" },
            ].map(({ icon: Icon, title, detail }) => (
              <div key={title} className="bg-surface px-4 py-3.5">
                <dt className="flex items-center gap-2 font-display text-xs font-semibold text-fg">
                  <Icon className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  {title}
                </dt>
                <dd className="mt-1 text-xs leading-snug text-fg-muted">{detail}</dd>
              </div>
            ))}
          </dl>
        </motion.div>

        <HeroLedgerShowcase reduceMotion={Boolean(reduce)} />
      </div>
    </section>
  );
}

/** Architectural Vault Hardware Showcase paired with live tabular reputation ledger telemetry. */
function HeroLedgerShowcase({ reduceMotion }: { reduceMotion: boolean }) {
  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, delay: 0.12, ease: EASE_OUT }}
      className="relative mx-auto w-full max-w-lg"
    >
      <div className="overflow-hidden rounded-lg border border-border-strong bg-surface shadow-lg">
        {/* Top instrument bezel bar */}
        <div className="flex items-center justify-between border-b border-border bg-surface-2 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
            <span className="font-mono text-xs font-medium text-fg">
              LendingVault.sol/soroban
            </span>
          </div>
          <span className="rounded-sm bg-accent-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-accent-soft-fg">
            SETTLEMENT ACTIVE
          </span>
        </div>

        {/* Bespoke generated obsidian & burnished gold vault monolith artwork */}
        <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-border bg-[#090B10]">
          <Image
            src="/assets/hero-vault-monolith.jpg"
            alt="Obsidian cryptographic collateral vault and amber credit core"
            fill
            priority
            sizes="(max-width: 1024px) 100vw, 480px"
            className="object-cover object-center"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#090B10] via-[#090B10]/60 to-transparent"
          />
          <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between text-[#F4F6FA]">
            <div>
              <p className="font-mono text-[11px] text-[#A3AEC2]">On-chain reputation score</p>
              <p className="font-display text-4xl font-bold leading-none tracking-tight text-white">
                <CountUp value="742" duration={1.1} />
                <span className="ml-2 font-mono text-xs font-medium text-[#F59E0B]">/ 850 MAX</span>
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-sm border border-[#10B981]/40 bg-[#0B2920]/90 px-2.5 py-1 font-mono text-xs font-semibold text-[#6EE7B7]">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Gold tier
            </span>
          </div>
        </div>

        {/* Tabular telemetry row */}
        <dl className="grid grid-cols-3 gap-px bg-border">
          {[
            { label: "Credit line", value: "7,420 XLM" },
            { label: "Annual rate", value: "10.00%" },
            { label: "Repayment", value: "100.0%" },
          ].map((stat) => (
            <div key={stat.label} className="bg-surface px-4 py-3.5">
              <dt className="text-[11px] font-medium text-fg-subtle">{stat.label}</dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-fg [font-variant-numeric:tabular-nums_slashed-zero]">
                {stat.value}
              </dd>
            </div>
          ))}
        </dl>

        {/* Bottom verification record */}
        <div className="flex items-center justify-between border-t border-border bg-bg-subtle px-4 py-2.5 text-xs text-fg-muted">
          <span className="font-mono">tx 3f9c...a71e</span>
          <span>120 XLM settled in 4.2s</span>
        </div>
      </div>
    </motion.div>
  );
}
