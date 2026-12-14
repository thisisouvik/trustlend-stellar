"use client";

import * as React from "react";
import { Tooltip as RadixTooltip } from "radix-ui";
import { cn } from "@/lib/utils";

export function TooltipProvider({
  delayDuration = 0,
  ...props
}: React.ComponentProps<typeof RadixTooltip.Provider>) {
  return <RadixTooltip.Provider delayDuration={delayDuration} {...props} />;
}

export function Tooltip({
  ...props
}: React.ComponentProps<typeof RadixTooltip.Root>) {
  return (
    <TooltipProvider>
      <RadixTooltip.Root {...props} />
    </TooltipProvider>
  );
}

export function TooltipTrigger({
  ...props
}: React.ComponentProps<typeof RadixTooltip.Trigger>) {
  return <RadixTooltip.Trigger {...props} />;
}

export function TooltipContent({
  className,
  sideOffset = 4,
  children,
  ...props
}: React.ComponentProps<typeof RadixTooltip.Content>) {
  return (
    <RadixTooltip.Portal>
      <RadixTooltip.Content
        sideOffset={sideOffset}
        className={cn(
          "z-50 w-fit rounded-md bg-fg px-3 py-1.5 text-xs text-fg-inverse shadow-md",
          className,
        )}
        {...props}
      >
        {children}
        <RadixTooltip.Arrow className="fill-fg" />
      </RadixTooltip.Content>
    </RadixTooltip.Portal>
  );
}
