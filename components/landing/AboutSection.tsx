"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { AboutContent, P2PStep } from "@/types/landing";
import { buttonClasses } from "@/components/ui/button";
import { SectionHeading } from "./SectionHeading";

interface AboutSectionProps {
  content: AboutContent;
  steps: P2PStep[];
}

export function AboutSection({ content, steps }: AboutSectionProps) {
  return (
    <section id="p2p" className="section-anchor border-b border-border bg-bg-subtle">
      <div className="crypto-container py-16 md:py-24">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <SectionHeading align="left" title={content.title} description={content.description} />
          <Link href="/auth" className={buttonClasses({ size: "lg" })}>
            Start a request
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-12 grid gap-px overflow-hidden rounded-lg border border-border bg-border md:grid-cols-3">
          {steps.map((step) => (
            <article key={step.step} className="flex flex-col justify-between bg-surface p-6">
              <div>
                <span className="inline-flex rounded-sm border border-border bg-surface-2 px-2.5 py-1 font-mono text-xs font-semibold text-primary">
                  Stage 0{step.step}
                </span>
                <h3 className="mt-4 font-display text-lg font-bold tracking-tight text-fg">
                  {step.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-fg-muted">
                  {step.description}
                </p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
