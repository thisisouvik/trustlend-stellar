"use client";

import { cn } from "@/components/ui/cn";

interface SectionHeadingProps {
  /** Retained optional for caller compatibility; craft discipline lets the heading speak directly without decorative eyebrows. */
  eyebrow?: string;
  title: string;
  description?: string;
  align?: "left" | "center";
  className?: string;
}

/** Authoritative display heading block aligned with DESIGN.md Swiss-industrial hierarchy. */
export function SectionHeading({ title, description, align = "center", className }: SectionHeadingProps) {
  return (
    <div
      className={cn(
        "max-w-2xl",
        align === "center" ? "mx-auto text-center" : "text-left",
        className,
      )}
    >
      <div
        aria-hidden="true"
        className={cn(
          "mb-4 h-0.5 w-10 bg-primary",
          align === "center" ? "mx-auto" : "",
        )}
      />
      <h2 className="font-display text-3xl font-bold leading-[1.06] tracking-[-0.03em] text-fg sm:text-4xl">
        {title}
      </h2>
      {description && (
        <p className="mt-4 max-w-[65ch] text-base leading-relaxed text-fg-muted sm:text-lg">
          {description}
        </p>
      )}
    </div>
  );
}
