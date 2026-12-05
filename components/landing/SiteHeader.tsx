"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { Menu, X } from "lucide-react";
import type { NavItem } from "@/types/landing";
import { BrandMark } from "@/components/ui/BrandMark";
import { ThemeToggle } from "@/components/ThemeToggle";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { EASE_OUT } from "@/lib/motion";

interface SiteHeaderProps {
  items: NavItem[];
  isAuthenticated?: boolean;
}

export function SiteHeader({ items, isAuthenticated = false }: SiteHeaderProps) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const cta = isAuthenticated
    ? { href: "/dashboard", label: "Open dashboard" }
    : { href: "/auth", label: "Sign in with wallet" };

  return (
    <header
      className={cn(
        "sticky top-0 z-40 border-b transition-colors duration-200",
        scrolled ? "border-border bg-bg/95 backdrop-blur-md" : "border-border/50 bg-bg/80 backdrop-blur-sm",
      )}
    >
      <div className="crypto-container flex h-16 items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-3" aria-label="TrustLend home">
          <BrandMark />
          <span className="leading-tight">
            <strong className="block font-display text-base font-bold tracking-[-0.02em] text-fg">
              TrustLend
            </strong>
            <small className="hidden font-mono text-[11px] text-fg-subtle sm:block">
              Soroban Credit Ledger
            </small>
          </span>
        </Link>

        <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary">
          {items.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="rounded-md px-3 py-1.5 text-sm font-medium text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2.5">
          <span className="hidden items-center gap-1.5 rounded-sm border border-border bg-surface px-2.5 py-1 font-mono text-[11px] text-fg-muted xl:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
            Stellar Testnet
          </span>
          <ThemeToggle className="hidden sm:inline-flex" />
          <Link href={cta.href} className={cn(buttonClasses({ size: "sm" }), "hidden sm:inline-flex")}>
            {cta.label}
          </Link>
          <button
            type="button"
            className="grid h-9 w-9 cursor-pointer place-items-center rounded-md border border-border bg-surface text-fg-muted transition-colors hover:border-border-strong hover:text-fg lg:hidden"
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={open}
          >
            {open ? <X className="h-4 w-4" aria-hidden="true" /> : <Menu className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {open && (
          <motion.nav
            className="border-t border-border bg-bg lg:hidden"
            aria-label="Primary mobile"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
          >
            <div className="crypto-container flex flex-col gap-1 py-3">
              {items.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="rounded-md px-3 py-2.5 text-sm font-medium text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
                >
                  {item.label}
                </a>
              ))}
              <div className="mt-2 flex items-center justify-between gap-3 border-t border-border pt-3">
                <ThemeToggle />
                <Link href={cta.href} className={buttonClasses({ size: "sm" })} onClick={() => setOpen(false)}>
                  {cta.label}
                </Link>
              </div>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
