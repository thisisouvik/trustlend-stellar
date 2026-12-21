"use client";

import { usePageMotion } from "@/components/PageMotion";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link, { useLinkStatus } from "next/link";
import { BrandMark } from "@/components/ui/BrandMark";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  BookOpen,
  ChartPie,
  Percent,
  Vault,
  Search,
  PanelLeft,
  ArrowUpRight,
  ShieldCheck,
  TrendingUp,
  BadgeDollarSign,
  Layers,
  CircleDollarSign,
  Activity,
  Briefcase,
  ChevronRight,
  ClipboardList,
  Coins,
  FileCheck2,
  Gift,
  History,
  Home,
  Landmark,
  ListChecks,
  LogOut,
  Menu,
  Settings,
  ShieldAlert,
  Store,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { NotificationWidget } from "./NotificationWidget";
import { ThemeToggle } from "@/components/ThemeToggle";
import { RpcWarningBanner } from "@/components/ui/RpcWarningBanner";
import { StatCard } from "@/components/ui/stat-card";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/components/ui/cn";
import { pageTransition } from "@/lib/motion";

import "./workspace.css";

interface WorkspaceLink {
  href: string;
  label: string;
}

interface WorkspaceMetric {
  label: string;
  value: string;
}

interface ProfileSummary {
  completion: number;
  kycStatus: string;
  warningText: string;
  requiredItems: string[];
}

interface WorkspaceFrameProps {
  loading?: boolean;
  roleLabel: string;
  heading: string;
  description: string;
  email: string | null;
  userName?: string | null;
  metrics: WorkspaceMetric[];
  links: WorkspaceLink[];
  currentPath?: string;
  profilePath?: string;
  profileSummary?: ProfileSummary;
  headerWidget?: ReactNode;
  showProfileAlert?: boolean;
  children?: ReactNode;
}

/** Icon per nav destination, matched on the href/label so link lists stay plain data. */
function iconFor(link: WorkspaceLink): LucideIcon {
  const key = `${link.href} ${link.label}`.toLowerCase();
  if (/rates/.test(key)) return Percent;
  if (/treasury/.test(key)) return Vault;
  if (/home|overview/.test(key)) return Home;
  if (/apply|loans/.test(key)) return Coins;
  if (/repay/.test(key)) return Wallet;
  if (/history|activity/.test(key)) return History;
  if (/task/.test(key)) return ListChecks;
  if (/refer/.test(key)) return Gift;
  if (/profile|settings/.test(key)) return Settings;
  if (/guide|docs/.test(key)) return BookOpen;
  if (/marketplace/.test(key)) return Store;
  if (/pool/.test(key)) return Landmark;
  if (/portfolio/.test(key)) return Briefcase;
  if (/risk|security/.test(key)) return ShieldAlert;
  if (/kyc/.test(key)) return FileCheck2;
  if (/user/.test(key)) return Users;
  return ClipboardList;
}

const metricIcons: Record<string, LucideIcon> = {
  "Trust score": ShieldCheck,
  "Available credit": Wallet,
  "Loan requests": ClipboardList,
  "Active loans": Coins,
  "Repayment rate": Percent,
  "Capital deployed": ChartPie,
  "Interest earned": TrendingUp,
  "Active positions": Layers,
  "Total users": Users,
  "Total loans": BadgeDollarSign,
  "High risk users": ShieldAlert,
};

function navGroup(href: string) {
  if (/\/(profile|borrowing|referrals|tasks)$/.test(href)) return "Account";
  if (/\/(kyc|security|rates|risk|activity|treasury|portfolio)$/.test(href)) return "Management";
  return "Workspace";
}

function NavigationIcon({ icon: Icon }: { icon: LucideIcon }) {
  const { pending } = useLinkStatus();
  return pending ? (
    <span aria-hidden="true" className="size-[18px] shrink-0 rounded-full border-2 border-primary border-r-transparent motion-safe:animate-spin" />
  ) : <Icon size={18} aria-hidden="true" />;
}

export function WorkspaceFrame({
  loading = false,
  roleLabel,
  heading,
  description,
  userName,
  metrics,
  links,
  currentPath,
  profilePath,
  profileSummary,
  headerWidget,
  showProfileAlert = true,
  children,
}: WorkspaceFrameProps) {
  const pathname = usePathname();
  const motionRoot = usePageMotion<HTMLDivElement>();
  const router = useRouter();
  const reduce = useReducedMotion();
  const drawer = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const resolvedPath = currentPath ?? pathname ?? links[0]?.href ?? "/dashboard";
  const resolvedProfilePath =
    profilePath ??
    links.find((item) => /profile|settings/i.test(item.label))?.href ??
    links[0]?.href ??
    "/dashboard";
  const displayName = userName && userName.trim() !== "" ? userName.trim() : "User";
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem("trustlend-nav") === "compact");
    } catch {
      // The sidebar still works when browser storage is disabled.
    }
    function onKey(event: KeyboardEvent) {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key === "k" &&
        !document.querySelector("dialog[open], [role=dialog]")
      ) {
        event.preventDefault();
        search.current?.showModal();
      }
    }
    const desktop = window.matchMedia("(min-width: 1024px)");
    const closeDrawer = () => {
      if (desktop.matches) drawer.current?.close();
    };
    desktop.addEventListener("change", closeDrawer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      desktop.removeEventListener("change", closeDrawer);
    };
  }, []);

  const normalizedLinks = links.filter((item, i, all) => all.findIndex((x) => x.href === item.href) === i);
  const matches = normalizedLinks.filter((item) =>
    item.label.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const current = normalizedLinks.find((item) => item.href === resolvedPath);
  const role = roleLabel.includes("Admin") ? "Admin" : roleLabel.split(" ")[0];
  const primary = normalizedLinks.find((item) =>
    item.href.endsWith(role === "Borrower" ? "/loans" : role === "Lender" ? "/marketplace" : "/users"),
  );

  const handleSignOut = async () => {
    drawer.current?.close();
    setSigningOut(true);
    try {
      const { signOut } = await import("@/lib/auth/siws-client");
      await signOut();
      router.push("/auth");
      router.refresh();
    } catch {
      setSigningOut(false);
    }
  };

  const sidebar = (
    <div
      className="desk-sidebar"
      onClick={(event) => {
        if ((event.target as HTMLElement).closest("a")) drawer.current?.close();
      }}
    >
      <div className="desk-brand">
        <Link href="/" className="flex items-center gap-2.5" aria-label="TrustLend home">
          <BrandMark />
          <span className="desk-label font-display text-[22px] font-extrabold tracking-tight text-fg">
            TrustLend
          </span>
        </Link>
        <button
          type="button"
          onClick={() => drawer.current?.close()}
          className="grid h-8 w-8 place-items-center rounded-md text-fg-muted hover:bg-surface-2 lg:hidden"
          aria-label="Close menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav aria-label={role + " navigation"}>
        {["Workspace", "Management", "Account"].map((group) => {
          const items = normalizedLinks.filter((item) => navGroup(item.href) === group);
          if (!items.length) return null;
          return (
            <div key={group} className="desk-group">
              <p className="desk-label">{group}</p>
              {items.map((item) => {
                const Icon = iconFor(item);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={item.label}
                    aria-label={item.label}
                    aria-current={resolvedPath === item.href ? "page" : undefined}
                  >
                    <NavigationIcon icon={Icon} />
                    <span className="desk-label">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          );
        })}
      </nav>

      {showProfileAlert && profileSummary ? (
        <section
          className="desk-label mx-3 my-3 rounded-card border border-warning/30 bg-warning-soft/60 p-4"
          aria-live="polite"
        >
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-warning-soft-fg">
            Action required
          </p>
          <p className="mt-1 font-display text-sm font-semibold text-fg">Profile &amp; KYC</p>
          <p className="mt-1 text-xs leading-relaxed text-fg-muted">{profileSummary.warningText}</p>
          <Progress
            value={profileSummary.completion}
            tone="warning"
            className="mt-3 bg-surface"
            label={`Profile ${profileSummary.completion}% complete`}
          />
          <p className="mt-1.5 text-[11px] text-fg-muted">{profileSummary.completion}% complete</p>
          {profileSummary.requiredItems.length > 0 && (
            <ul className="mt-2 space-y-1 text-xs text-fg-muted">
              {profileSummary.requiredItems.map((item) => (
                <li key={item} className="flex items-center gap-1.5">
                  <span className="h-1 w-1 rounded-full bg-warning" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          )}
          <Link
            href={resolvedProfilePath}
            className="mt-3 inline-flex h-8 items-center rounded-full bg-fg px-3 text-xs font-semibold text-fg-inverse transition-opacity hover:opacity-90"
          >
            Complete profile
          </Link>
        </section>
      ) : null}

      <div className="desk-account border-t border-border p-3">
        <div className="flex items-center gap-3 rounded-lg p-2">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary-soft font-display text-xs font-bold text-primary-soft-fg">
            {loading ? null : initials || "U"}
          </span>
          <div className="desk-label min-w-0 flex-1">
            {loading ? (
              <div className="my-1 h-3 w-20 rounded-full bg-surface-2" aria-hidden="true" />
            ) : (
              <p className="truncate text-sm font-semibold text-fg">{displayName}</p>
            )}
            <p className="truncate text-[11px] text-fg-subtle">{role}</p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="grid h-8 w-8 place-items-center rounded-md text-fg-subtle transition-colors hover:bg-surface-2 hover:text-danger disabled:opacity-50"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div ref={motionRoot} className="capitalio-dashboard" data-compact={collapsed}>
      <dialog
        ref={drawer}
        className="desk-drawer"
        aria-label="Dashboard navigation"
        onClick={(event) => {
          if (event.target === event.currentTarget) drawer.current?.close();
        }}
      >
        {sidebar}
      </dialog>
      <dialog
        ref={search}
        className="desk-search"
        aria-label="Find a page"
        onClose={() => setQuery("")}
        onClick={(event) => {
          if (event.target === event.currentTarget) search.current?.close();
        }}
      >
        <div className="flex items-center gap-3 border-b border-border p-4">
          <Search size={18} />
          <input
            autoFocus
            className="min-w-0 flex-1"
            placeholder="Find a page"
            aria-label="Find a page"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && matches[0]) {
                search.current?.close();
                router.push(matches[0].href);
              }
            }}
          />
          <button aria-label="Close search" onClick={() => search.current?.close()}>
            <X size={18} />
          </button>
        </div>
        <div className="p-2">
          {matches.map((item) => {
            const Icon = iconFor(item);
            return (
              <Link key={item.href} href={item.href} onClick={() => search.current?.close()}>
                <Icon size={17} />
                {item.label}
              </Link>
            );
          })}
          {!matches.length && <p className="p-4 text-sm text-fg-muted">No matching pages</p>}
        </div>
      </dialog>
      <aside className="desk-rail" aria-label="Dashboard sidebar">
        {sidebar}
      </aside>
      <div className="min-w-0 flex-1">
        <RpcWarningBanner />
        <header className="desk-top">
          <button
            className="desk-icon lg:hidden"
            onClick={() => drawer.current?.showModal()}
            aria-label="Open menu"
          >
            <Menu size={19} />
          </button>
          <button
            className="desk-icon max-lg:hidden"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            onClick={() => {
              setCollapsed(!collapsed);
              try {
                localStorage.setItem("trustlend-nav", collapsed ? "full" : "compact");
              } catch {
                // Keep the preference for this page only.
              }
            }}
          >
            <PanelLeft size={18} />
          </button>
          <Link className="text-sm font-semibold" href={normalizedLinks[0]?.href ?? "/dashboard"}>
            {role}
          </Link>
          <ChevronRight size={15} className="text-fg-subtle max-sm:hidden" />
          <span className="truncate text-sm text-fg-muted max-sm:hidden">{current?.label ?? heading}</span>
          <button className="desk-find" onClick={() => search.current?.showModal()} aria-label="Search pages">
            <Search size={16} />
            <span className="max-md:hidden">Find a page</span>
            <kbd className="max-md:hidden">Ctrl K</kbd>
          </button>
          <ThemeToggle />
          <NotificationWidget />
        </header>

        <main className="desk-main" aria-busy={loading}>
          <div className="desk-heading">
            <div>
              <h1 className="font-display">{heading}</h1>
              {description && <p>{description}</p>}
            </div>
            {primary && normalizedLinks[0]?.href === resolvedPath && (
              <Link href={primary.href} className="desk-primary">
                {primary.label}
                <ArrowUpRight size={16} />
              </Link>
            )}
          </div>

          {metrics.length > 0 && (
            <div className={cn("desk-metrics", metrics.length === 3 && "desk-metrics-three")}>
              {metrics.map((metric, i) => {
                const Icon = metricIcons[metric.label] ?? (i ? Activity : CircleDollarSign);
                return (
                  <StatCard
                    key={metric.label}
                    label={metric.label}
                    value={metric.value}
                    index={i}
                    icon={<Icon size={17} />}
                    tone={metric.label === "High risk users" ? "danger" : i === 1 ? "accent" : "primary"}
                  />
                );
              })}
            </div>
          )}

          {headerWidget && <div className="desk-wallet">{headerWidget}</div>}
          <AnimatePresence mode="wait" initial={false}>
            <motion.section key={pathname} {...(reduce ? {} : pageTransition)} className="workspace-content">
              {children}
            </motion.section>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
