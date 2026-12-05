"use client";

import { Check } from "lucide-react";
import type { ReasonItem } from "@/types/landing";
import { SectionHeading } from "./SectionHeading";

interface UspSectionProps {
  items: ReasonItem[];
}

export function UspSection({ items }: UspSectionProps) {
  return (
    <section className="section-anchor border-b border-border bg-bg">
      <div className="crypto-container py-16 md:py-24">
        <div className="grid items-start gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-14">
          <SectionHeading
            align="left"
            title="Built for people the credit system left out"
            description="Freelancers, gig workers, and local merchants already earn consistently. TrustLend converts verified financial behavior into transparent credit lines."
          />

          <ul className="grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-2">
            {items.map((item) => (
              <li
                key={item.title}
                className="flex items-center gap-3 bg-surface px-5 py-4 text-sm font-medium text-fg transition-colors hover:bg-surface-hover"
              >
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-sm bg-accent-soft text-accent-soft-fg">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                {item.title}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
