import { cn } from "./cn";

interface BrandMarkProps {
  className?: string;
}

/** Architectural interlocking hexagon + ledger bar mark aligned with hero monolith. */
export function BrandMark({ className }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className={cn("h-9 w-9 shrink-0", className)}
    >
      <rect
        x="1"
        y="1"
        width="34"
        height="34"
        rx="6"
        className="fill-surface-2 stroke-border-strong"
        strokeWidth="1.5"
      />
      <path
        d="M18 6.5L27.5 12V24L18 29.5L8.5 24V12L18 6.5Z"
        className="stroke-primary"
        strokeWidth="2"
        strokeLinejoin="miter"
      />
      <path
        d="M18 11.2L23.5 14.4V21.6L18 24.8L12.5 21.6V14.4L18 11.2Z"
        className="fill-primary/15 stroke-accent"
        strokeWidth="1.5"
      />
      <path
        d="M15 16.5H21M18 16.5V22"
        className="stroke-fg"
        strokeWidth="2"
        strokeLinecap="square"
      />
    </svg>
  );
}
