"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowLeft, Check, Coins, Landmark, ShieldCheck, type LucideIcon } from "lucide-react";
import { BrandMark } from "@/components/ui/BrandMark";
import { StellarSignInButton } from "@/components/auth/StellarSignInButton";
import { ThemeToggle } from "@/components/ThemeToggle";
import { cn } from "@/components/ui/cn";
import { EASE_OUT } from "@/lib/motion";

type AuthSelectableRole = "borrower" | "lender";

const ROLE_META: Record<AuthSelectableRole, { label: string; icon: LucideIcon; tagline: string; points: string[] }> = {
  borrower: {
    label: "Borrower",
    icon: Coins,
    tagline: "Access micro-loans built on verified financial behavior.",
    points: ["Behavior-based trust score", "No collateral required for starter lines", "Repay early, pay less interest"],
  },
  lender: {
    label: "Lender",
    icon: Landmark,
    tagline: "Earn transparent returns by funding verified borrowers.",
    points: ["Fund direct requests or lending pools", "Every borrower carries an on-chain score", "Repayments settle straight to your wallet"],
  },
};

const DEFAULT_POINTS = [
  "Sign in by signing a challenge — zero passwords",
  "Non-custodial: private keys never leave your wallet",
  "Varial, xBull, Albedo and WalletConnect v2 supported",
];

export function AuthPageClient() {
  const [role, setRole] = useState<AuthSelectableRole | null>(null);
  const meta = role ? ROLE_META[role] : null;

  return (
    <main className="grid min-h-screen bg-bg text-fg lg:grid-cols-[1.05fr_1fr]">
      {/* Left — Obsidian Vault architectural panel */}
      <aside
        className="relative hidden overflow-hidden border-r border-border bg-[#090B10] p-10 text-[#F4F6FA] lg:flex lg:flex-col lg:justify-between"
        aria-hidden="true"
      >
        <Image
          src="/assets/hero-vault-monolith.jpg"
          alt=""
          fill
          priority
          sizes="50vw"
          className="object-cover object-center opacity-35"
        />
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(9,11,16,0.88) 0%, rgba(9,11,16,0.55) 45%, rgba(9,11,16,0.96) 100%)",
          }}
        />

        <Link href="/" className="relative flex items-center gap-3">
          <BrandMark />
          <span className="font-display text-lg font-bold tracking-tight text-white">TrustLend</span>
        </Link>

        <div className="relative max-w-md">
          <motion.div
            key={role ?? "none"}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, ease: EASE_OUT }}
            className="rounded-lg border border-[#262D40] bg-[#121620]/90 p-6 backdrop-blur-sm"
          >
            <span className="inline-flex items-center gap-2 rounded-sm border border-[#F59E0B]/35 bg-[#2A1E08] px-2.5 py-1 font-mono text-xs font-semibold text-[#FCD34D]">
              {meta ? <meta.icon className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5" />}
              {meta ? `Role selected: ${meta.label}` : "Non-custodial challenge"}
            </span>
            <h2 className="mt-5 font-display text-2xl font-bold leading-tight tracking-tight text-white xl:text-3xl">
              {meta ? meta.tagline : "Credit built on behavior, not collateral."}
            </h2>
            <ul className="mt-5 space-y-3 text-sm text-[#A3AEC2]">
              {(meta ? meta.points : DEFAULT_POINTS).map((p) => (
                <li key={p} className="flex items-center gap-3">
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded-sm bg-[#0B2920] text-[#6EE7B7]">
                    <Check className="h-3 w-3" />
                  </span>
                  {p}
                </li>
              ))}
            </ul>
          </motion.div>
        </div>

        <p className="relative flex items-center gap-2 font-mono text-xs text-[#7C88A0]">
          <ShieldCheck className="h-4 w-4 text-[#10B981]" /> Sign-In with Stellar (SEP-0010) · Stellar Testnet
        </p>
      </aside>

      {/* Right — Sign-in terminal */}
      <section className="flex flex-col px-6 py-8 sm:px-10 lg:px-16">
        <div className="flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-medium text-fg-muted transition-colors hover:text-fg">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to home
          </Link>
          <ThemeToggle />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: EASE_OUT }}
          className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10"
        >
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <BrandMark className="h-8 w-8" />
            <span className="font-display text-lg font-bold tracking-tight">TrustLend</span>
          </div>

          <h1 className="font-display text-3xl font-bold tracking-tight text-fg">Connect your wallet</h1>
          <p className="mt-2 text-sm text-fg-muted">Select your protocol role, then sign the authentication challenge.</p>

          <div className="mt-8" role="group" aria-label="Choose your role">
            <p className="text-xs font-semibold text-fg-muted">Account role</p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              {(["borrower", "lender"] as AuthSelectableRole[]).map((r) => {
                const Icon = ROLE_META[r].icon;
                const active = role === r;
                return (
                  <button
                    key={r}
                    type="button"
                    id={`role-tab-${r}`}
                    onClick={() => setRole(r)}
                    aria-pressed={active}
                    className={cn(
                      "flex cursor-pointer flex-col items-start gap-3 rounded-md border p-4 text-left transition-[border-color,background-color]",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "border-primary bg-primary-soft/65 shadow-sm"
                        : "border-border bg-surface hover:border-border-strong hover:bg-surface-hover",
                    )}
                  >
                    <span
                      className={cn(
                        "grid h-9 w-9 place-items-center rounded-sm border",
                        active
                          ? "border-primary bg-primary text-primary-fg"
                          : "border-border bg-surface-2 text-fg-muted",
                      )}
                    >
                      <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block font-display text-sm font-bold text-fg">{ROLE_META[r].label}</span>
                      <span className="mt-0.5 block text-xs text-fg-muted">
                        {r === "borrower" ? "Borrow & build trust" : "Fund loans & earn yield"}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-8">
            <StellarSignInButton className="w-full" disabled={!role} role={role ?? undefined} />
          </div>

          <p className="mt-4 text-center text-xs text-fg-subtle">
            {role
              ? "Existing accounts preserve their stored role; this selection sets the role for new wallets."
              : "Choose Borrower or Lender above to unlock wallet sign-in."}
          </p>

          <p className="mt-10 text-center text-xs text-fg-subtle">
            By continuing you agree to TrustLend&apos;s{" "}
            <a href="#" className="font-medium text-fg-muted underline-offset-2 hover:underline">
              Terms
            </a>{" "}
            and{" "}
            <a href="#" className="font-medium text-fg-muted underline-offset-2 hover:underline">
              Privacy Policy
            </a>
            .
          </p>
        </motion.div>
      </section>
    </main>
  );
}
