"use client";

import { useState, useEffect, useRef, type ReactNode } from "react";
import { AlertTriangle, Cpu, Database, PenLine } from "lucide-react";
import { formatNumber } from "@/lib/utils/formatting";
import type { SimulationResult } from "@/lib/stellar/simulation";
import { Progress } from "@/components/ui/progress";

interface SimulationPreviewProps {
  result: SimulationResult | null;
  loading: boolean;
  methodLabel?: string;
}

function AnimatedValue({ value, suffix = "" }: { value: number; suffix?: string }) {
  const [display, setDisplay] = useState(0);
  const frameRef = useRef(0);

  useEffect(() => {
    if (value === 0) {
      frameRef.current = requestAnimationFrame(() => setDisplay(0));
      return;
    }
    const duration = 450;
    const start = performance.now();

    const tick = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(value * eased));
      if (progress < 1) {
        frameRef.current = requestAnimationFrame(tick);
      }
    };
    frameRef.current = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(frameRef.current);
  }, [value]);

  return (
    <span className="font-mono [font-variant-numeric:tabular-nums_slashed-zero]">
      {formatNumber(display)}
      {suffix}
    </span>
  );
}

function MetricTile({
  label,
  value,
  suffix = "",
  icon,
  toneClass,
}: {
  label: string;
  value: number;
  suffix?: string;
  icon: ReactNode;
  toneClass: string;
}) {
  return (
    <div className="bg-surface px-3 py-3 text-center">
      <div className="mx-auto mb-1.5 flex justify-center text-fg-muted" aria-hidden="true">
        {icon}
      </div>
      <p className={`text-sm font-bold ${toneClass}`}>
        <AnimatedValue value={value} suffix={suffix} />
      </p>
      <p className="mt-1 text-[11px] font-medium text-fg-subtle">{label}</p>
    </div>
  );
}

function SimulationSkeleton() {
  return (
    <div className="grid gap-3" aria-busy="true" aria-label="Simulating transaction">
      <div className="h-3.5 w-3/5 animate-pulse rounded-sm bg-surface-2" />
      <div className="grid grid-cols-3 gap-2">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-18 animate-pulse rounded-md border border-border bg-surface-2" />
        ))}
      </div>
      <div className="h-3.5 w-2/5 animate-pulse rounded-sm bg-surface-2" />
    </div>
  );
}

function SimulationError({ error, methodLabel }: { error: string; methodLabel?: string }) {
  return (
    <div className="rounded-md border border-danger/35 bg-danger-soft p-4">
      <div className="mb-2 flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
        <p className="font-display text-sm font-bold text-danger-soft-fg">
          Simulation {methodLabel ? `"${methodLabel}" ` : ""}failed
        </p>
      </div>
      <p className="font-mono text-xs leading-relaxed text-danger-soft-fg">{error}</p>
      <p className="mt-2 text-xs text-fg-muted">
        The contract rejected this simulation. Review parameters or cancel before signing.
      </p>
    </div>
  );
}

export function SimulationPreview({ result, loading, methodLabel }: SimulationPreviewProps) {
  if (loading) {
    return <SimulationSkeleton />;
  }

  if (!result) {
    return null;
  }

  if (!result.success) {
    return <SimulationError error={result.error ?? "Unknown simulation error"} methodLabel={methodLabel} />;
  }

  const instPct = Math.min(100, Math.round((result.resources.instructions / 10_000_000) * 100));
  const memPct = Math.min(100, Math.round(((result.resources.readBytes + result.resources.writeBytes) / 200_000) * 100));

  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-3 gap-px overflow-hidden rounded-md border border-border bg-border">
        <MetricTile
          icon={<Cpu className="h-4 w-4" />}
          label="CPU Instructions"
          value={result.resources.instructions}
          toneClass="text-primary"
        />
        <MetricTile
          icon={<Database className="h-4 w-4" />}
          label="Read Bytes"
          value={result.resources.readBytes}
          suffix=" B"
          toneClass="text-accent"
        />
        <MetricTile
          icon={<PenLine className="h-4 w-4" />}
          label="Write Bytes"
          value={result.resources.writeBytes}
          suffix=" B"
          toneClass="text-info"
        />
      </div>

      <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface-2 px-3.5 py-2.5">
        <span className="text-xs font-medium text-fg-muted">Estimated Network Fee</span>
        <span className="font-mono text-sm font-bold text-primary [font-variant-numeric:tabular-nums_slashed-zero]">
          ~{result.feeXlm} XLM
        </span>
      </div>

      <div className="grid gap-2.5">
        <div>
          <div className="mb-1 flex justify-between font-mono text-[11px] text-fg-muted [font-variant-numeric:tabular-nums]">
            <span>CPU budget</span>
            <span>{formatNumber(result.resources.instructions)} / 10M</span>
          </div>
          <Progress value={instPct} className="h-1.5" />
        </div>
        <div>
          <div className="mb-1 flex justify-between font-mono text-[11px] text-fg-muted [font-variant-numeric:tabular-nums]">
            <span>Ledger I/O</span>
            <span>{formatNumber(result.resources.readBytes + result.resources.writeBytes)} B / 200KB</span>
          </div>
          <Progress value={memPct} className="h-1.5" />
        </div>
      </div>

      <p className="text-center font-mono text-[11px] text-fg-subtle [font-variant-numeric:tabular-nums]">
        {result.resources.ledgerFootprintEntries} ledger entr{result.resources.ledgerFootprintEntries === 1 ? "y" : "ies"} in footprint
      </p>
    </div>
  );
}
