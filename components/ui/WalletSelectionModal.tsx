"use client";

import { useEffect, useRef } from "react";
import { ArrowRight, X } from "lucide-react";
import { FocusTrap } from "@/components/ui/FocusTrap";
import { cn } from "@/components/ui/cn";
import {
  getWalletProviderLabel,
  isWalletConnectConfigured,
  type StellarWalletProvider,
} from "@/lib/stellar/wallet-providers";

interface WalletSelectionModalProps {
  open: boolean;
  /** A connection is in flight — options are locked and the modal cannot be dismissed. */
  busy?: boolean;
  selectedProvider: StellarWalletProvider;
  /**
   * Called with the chosen wallet. Callers are expected to close the modal
   * before starting the connection: WalletConnect renders its QR code in its own
   * overlay, which would otherwise stack underneath this one.
   */
  onSelect: (provider: StellarWalletProvider) => void;
  onClose: () => void;
  title?: string;
  description?: string;
}

interface WalletOption {
  provider: StellarWalletProvider;
  title: string;
  description: string;
  /** Shown as a pill next to the name, e.g. to flag the mobile QR flow. */
  badge?: string;
}

const WALLET_OPTIONS: WalletOption[] = [
  {
    provider: "freighter",
    title: "Varial",
    description: "Use the Varial browser extension wallet (formerly Freighter) already supported by TrustLend.",
  },
  {
    provider: "walletconnect",
    title: "WalletConnect",
    description:
      "Scan a QR code with LOBSTR, Varial Mobile, or any other WalletConnect v2 Stellar wallet.",
    badge: "Mobile",
  },
  {
    provider: "xbull",
    title: "xBull",
    description: "Connect through the xBull extension or its web wallet.",
  },
  {
    provider: "albedo",
    title: "Albedo",
    description: "Connect and sign through Albedo as an alternative Stellar wallet flow.",
  },
];

export function WalletSelectionModal({
  open,
  busy = false,
  selectedProvider,
  onSelect,
  onClose,
  title = "Select a Stellar wallet",
  description = "Choose how you want to connect and sign transactions on TrustLend.",
}: WalletSelectionModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const firstOptionRef = useRef<HTMLButtonElement>(null);

  // WalletConnect needs a project id at build time; without one, surface why the
  // option cannot be used instead of failing after the user clicks it.
  const walletConnectReady = isWalletConnectConfigured();

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open && !busy) {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, busy, onClose]);

  // Return focus to trigger when modal closes
  useEffect(() => {
    if (!open) {
      const trigger = document.querySelector("[data-wallet-select-trigger]") as HTMLElement;
      trigger?.focus();
    } else {
      // Focus first option when modal opens
      setTimeout(() => firstOptionRef.current?.focus(), 0);
    }
  }, [open]);

  if (!open) {
    return null;
  }

  return (
    <div
      onClick={busy ? undefined : onClose}
      role="presentation"
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-overlay p-4 backdrop-blur-sm"
    >
      <FocusTrap active={true} initialFocusRef={firstOptionRef}>
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="wallet-modal-title"
          aria-describedby="wallet-modal-description"
          onClick={(event) => event.stopPropagation()}
          className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg border border-border-strong bg-surface p-6 shadow-lg"
        >
          <div className="mb-5 flex items-start justify-between gap-4 border-b border-border pb-4">
            <div>
              <h3 id="wallet-modal-title" className="font-display text-lg font-bold tracking-tight text-fg">
                {title}
              </h3>
              <p id="wallet-modal-description" className="mt-1 text-sm leading-relaxed text-fg-muted">
                {description}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              aria-label="Close wallet selection dialog"
              ref={closeButtonRef}
              className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-md border border-border bg-surface-2 text-fg-muted transition-colors hover:border-border-strong hover:text-fg disabled:cursor-not-allowed disabled:opacity-50"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid gap-2.5" role="listbox" aria-label="Available Stellar wallets">
            {WALLET_OPTIONS.map((option, index) => {
              const active = option.provider === selectedProvider;
              const unavailable = option.provider === "walletconnect" && !walletConnectReady;
              const disabled = busy || unavailable;
              return (
                <button
                  key={option.provider}
                  type="button"
                  onClick={() => onSelect(option.provider)}
                  disabled={disabled}
                  role="option"
                  aria-selected={active}
                  ref={index === 0 ? firstOptionRef : undefined}
                  className={cn(
                    "group w-full cursor-pointer rounded-md border p-4 text-left transition-colors",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "border-primary bg-primary-soft/60"
                      : "border-border bg-surface-2 hover:border-border-strong hover:bg-surface-hover",
                    disabled && "cursor-not-allowed opacity-55",
                  )}
                >
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="font-display text-sm font-bold text-fg">{option.title}</strong>
                        {option.badge ? (
                          <span className="rounded-sm border border-accent/30 bg-accent-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-accent-soft-fg">
                            {option.badge}
                          </span>
                        ) : null}
                        {active ? (
                          <span className="rounded-sm border border-primary/35 bg-primary-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-primary-soft-fg">
                            Selected
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-fg-muted">
                        {unavailable
                          ? "Unavailable — this deployment has no WalletConnect project id configured."
                          : option.description}
                      </p>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden="true" />
                  </div>
                </button>
              );
            })}
          </div>

          <p className="mt-4 border-t border-border pt-3 font-mono text-xs text-fg-muted">
            Current default: <strong className="text-fg">{getWalletProviderLabel(selectedProvider)}</strong>
          </p>
        </div>
      </FocusTrap>
    </div>
  );
}
