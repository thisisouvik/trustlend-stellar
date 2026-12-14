import { cn } from "./cn";

interface BrandMarkProps {
  className?: string;
}

export function BrandMark({ className }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className={cn("h-9 w-9 shrink-0", className)}
    >
      <path fill="#6345ef" d="M18 1 35 10 18 19 1 10Z" />
      <path fill="#967afa" d="m1 15 17 9 17-9v6L18 30 1 21Z" />
      <path fill="#5031ce" d="m1 24 17 9 17-9v3L18 36 1 27Z" />
    </svg>
  );
}
