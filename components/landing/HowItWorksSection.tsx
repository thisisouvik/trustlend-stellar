"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { HowItWorksStep } from "@/types/landing";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { EASE_OUT } from "@/lib/motion";
import { SectionHeading } from "./SectionHeading";

interface HowItWorksSectionProps {
  steps: HowItWorksStep[];
}

const STEP_DURATION_MS = 6000;

export function HowItWorksSection({ steps }: HowItWorksSectionProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const prefersReducedMotion = useReducedMotion();

  const autoplay = !prefersReducedMotion && !paused;

  useEffect(() => {
    if (!autoplay || steps.length < 2) return;
    const timer = setTimeout(() => {
      setActiveIndex((current) => (current + 1) % steps.length);
    }, STEP_DURATION_MS);
    return () => clearTimeout(timer);
  }, [autoplay, activeIndex, steps.length]);

  const select = useCallback((index: number) => setActiveIndex(index), []);

  const onRailKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft" && event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      setActiveIndex((current) => {
        const delta = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
        return (current + delta + steps.length) % steps.length;
      });
    },
    [steps.length],
  );

  if (steps.length === 0) return null;
  const active = steps[activeIndex];

  return (
    <section id="how-it-works" className="section-anchor border-b border-border bg-bg">
      <div className="crypto-container py-16 md:py-24">
        <SectionHeading
          title="Four steps from wallet to funded loan"
          description="Every step is enforced on-chain by verifiable Soroban contracts. Inspect each phase or hover to hold."
        />

        <div
          className="mt-12 grid overflow-hidden rounded-lg border border-border bg-border gap-px lg:grid-cols-[minmax(0,0.88fr)_minmax(0,1.12fr)]"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocusCapture={() => setPaused(true)}
          onBlurCapture={() => setPaused(false)}
        >
          {/* Stepper rail */}
          <div
            className="flex flex-col divide-y divide-border bg-surface"
            role="tablist"
            aria-label="How TrustLend works"
            onKeyDown={onRailKeyDown}
          >
            {steps.map((step, index) => {
              const isActive = index === activeIndex;
              return (
                <button
                  key={step.id}
                  type="button"
                  role="tab"
                  id={`how-tab-${step.id}`}
                  aria-selected={isActive}
                  aria-controls={`how-panel-${step.id}`}
                  tabIndex={isActive ? 0 : -1}
                  onClick={() => select(index)}
                  className={cn(
                    "relative flex w-full cursor-pointer items-start gap-4 px-5 py-5 text-left transition-colors",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    isActive ? "bg-surface-2" : "bg-surface hover:bg-surface-hover",
                  )}
                >
                  <span
                    className={cn(
                      "grid h-8 w-8 shrink-0 place-items-center rounded-sm border font-mono text-xs font-semibold",
                      isActive
                        ? "border-primary bg-primary text-primary-fg"
                        : "border-border bg-bg-subtle text-fg-muted",
                    )}
                    aria-hidden="true"
                  >
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-mono text-[11px] font-medium text-fg-subtle">
                      {step.caption}
                    </span>
                    <span className={cn("mt-1 block font-display text-base font-bold tracking-tight", isActive ? "text-fg" : "text-fg-muted")}>
                      {step.title}
                    </span>
                  </span>

                  {isActive ? (
                    <motion.span
                      className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-primary"
                      aria-hidden="true"
                      key={`${step.id}-${autoplay}`}
                      initial={{ scaleX: autoplay ? 0 : 1 }}
                      animate={{ scaleX: 1 }}
                      transition={
                        autoplay
                          ? { duration: STEP_DURATION_MS / 1000, ease: "linear" }
                          : { duration: 0.2, ease: "easeOut" }
                      }
                    />
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Stage panel */}
          <div
            className="flex flex-col justify-between bg-surface p-6 sm:p-8"
            role="tabpanel"
            id={`how-panel-${active.id}`}
            aria-labelledby={`how-tab-${active.id}`}
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={active.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.28, ease: EASE_OUT }}
                className="flex-1"
              >
                <StepVisual visual={active.visual} animate={!prefersReducedMotion} />
                <h3 className="mt-6 font-display text-xl font-bold tracking-tight text-fg sm:text-2xl">
                  {active.title}
                </h3>
                <p className="mt-3 max-w-[60ch] text-sm leading-relaxed text-fg-muted sm:text-base">
                  {active.description}
                </p>
              </motion.div>
            </AnimatePresence>

            <div className="mt-8 flex items-center justify-between border-t border-border pt-5">
              <span className="font-mono text-xs text-fg-subtle">
                Phase {String(activeIndex + 1).padStart(2, "0")} / {String(steps.length).padStart(2, "0")}
              </span>
              <a href="/auth" className={buttonClasses({ size: "md" })}>
                Get started free
              </a>
            </div>
          </div>
        </div>

        <p className="sr-only" aria-live="polite">
          {`Step ${activeIndex + 1} of ${steps.length}: ${active.title}`}
        </p>
      </div>
    </section>
  );
}

const PULSE = {
  animate: { opacity: [0.4, 1, 0.4] },
  transition: { duration: 2.2, repeat: Infinity, ease: "easeInOut" as const },
};

function StepVisual({
  visual,
  animate,
}: {
  visual: HowItWorksStep["visual"];
  animate: boolean;
}) {
  const pulse = animate ? PULSE : { animate: { opacity: 1 } };

  return (
    <div className="rounded-md border border-border bg-bg-subtle p-4" aria-hidden="true">
      <svg viewBox="0 0 320 150" role="presentation" className="h-auto w-full">
        <defs>
          <linearGradient id="how-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--primary)" />
            <stop offset="100%" stopColor="var(--accent)" />
          </linearGradient>
        </defs>

        {visual === "wallet" ? (
          <g>
            <rect x="28" y="38" width="104" height="74" rx="6" fill="var(--surface)" stroke="var(--primary)" strokeWidth="2" />
            <circle cx="110" cy="75" r="7" fill="var(--primary)" />
            <motion.g {...pulse}>
              <path d="M142 75 H196" stroke="var(--accent)" strokeWidth="2" strokeDasharray="6 6" />
              <path d="M188 68 L196 75 L188 82" fill="none" stroke="var(--accent)" strokeWidth="2" />
            </motion.g>
            <rect x="204" y="46" width="88" height="58" rx="6" fill="var(--surface)" stroke="var(--border-strong)" strokeWidth="2" />
            <path d="M232 75 l10 10 l20 -22" fill="none" stroke="var(--accent)" strokeWidth="3" strokeLinecap="square" strokeLinejoin="miter" />
          </g>
        ) : null}

        {visual === "reputation" ? (
          <g>
            {[0, 1, 2, 3, 4].map((i) => (
              <motion.rect
                key={i}
                x={44 + i * 44}
                width="26"
                rx="3"
                fill={i === 4 ? "var(--primary)" : "var(--accent)"}
                opacity={0.35 + i * 0.16}
                y={120 - (i + 1) * 16}
                height={(i + 1) * 16}
                initial={animate ? { scaleY: 0 } : false}
                animate={{ scaleY: 1 }}
                style={{ originY: 1, transformBox: "fill-box" }}
                transition={{ duration: 0.4, delay: i * 0.08, ease: "easeOut" }}
              />
            ))}
            <path d="M32 124 H288" stroke="var(--border-strong)" strokeWidth="2" />
          </g>
        ) : null}

        {visual === "funding" ? (
          <g>
            <rect x="34" y="48" width="54" height="54" rx="6" fill="var(--surface)" stroke="var(--border-strong)" strokeWidth="2" />
            <rect x="124" y="46" width="72" height="58" rx="6" fill="var(--surface)" stroke="var(--primary)" strokeWidth="2" />
            <rect x="150" y="68" width="20" height="18" rx="2" fill="var(--primary)" />
            <path d="M154 68 v-6 a6 6 0 0 1 12 0 v6" fill="none" stroke="var(--primary)" strokeWidth="2.5" />
            <rect x="232" y="48" width="54" height="54" rx="6" fill="var(--surface)" stroke="var(--accent)" strokeWidth="2" />
            <motion.circle
              cx="61"
              cy="75"
              r="5"
              fill="var(--accent)"
              animate={animate ? { cx: [61, 160, 259] } : { cx: 160 }}
              transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
            />
          </g>
        ) : null}

        {visual === "repayment" ? (
          <g>
            <motion.path
              d="M40 116 C 96 116, 108 58, 160 58 S 232 32, 284 32"
              fill="none"
              stroke="url(#how-grad)"
              strokeWidth="3"
              strokeLinecap="square"
              initial={animate ? { pathLength: 0 } : false}
              animate={{ pathLength: 1 }}
              transition={{ duration: 1.2, ease: "easeOut" }}
            />
            <path d="M32 124 H288" stroke="var(--border-strong)" strokeWidth="2" />
            <motion.circle cx="284" cy="32" r="6" fill="var(--primary)" {...pulse} />
          </g>
        ) : null}
      </svg>
    </div>
  );
}
