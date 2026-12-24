"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

interface ErrorFallbackProps {
  error?: (Error & { digest?: string }) | null;
  reset?: () => void;
  title?: string;
  description?: string;
}

function formatUserErrorMessage(error: Error & { digest?: string }): string {
  const raw = error.message ?? "";
  if (/minified react error #441|server components render/i.test(raw)) {
    return error.digest
      ? `A temporary server error prevented this page from loading. Reference: ${error.digest}`
      : "A temporary server error prevented this page from loading. Please try again.";
  }
  return error.digest ? `${raw} (Reference: ${error.digest})` : raw;
}

export function ErrorFallback({
  error,
  reset,
  title = "Something went wrong",
  description = "An unexpected error occurred while rendering this page. Please try again.",
}: ErrorFallbackProps) {
  useEffect(() => {
    if (!error) return;
    console.error("[dashboard] boundary error", error.digest ?? "no-digest", error.message);
  }, [error]);

  return (
    <main className="role-dashboard-shell">
      <section className="role-dashboard-card role-dashboard-card--wide">
        <div className="workspace-layout" style={{ gridTemplateColumns: "1fr" }}>
          <div className="workspace-main-panel" style={{ textAlign: "center", padding: "4rem 2rem" }}>
            <div
              style={{
                width: 72,
                height: 72,
                borderRadius: "999px",
                margin: "0 auto 1.5rem",
                background:
                  "radial-gradient(circle at 28% 24%, color-mix(in srgb, var(--fg) 95%, transparent), color-mix(in srgb, var(--fg) 0%, transparent) 35%), linear-gradient(145deg, var(--primary), #2dd39f)",
                boxShadow: "0 10px 18px color-mix(in srgb, var(--primary-hover) 32%, transparent)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "2rem",
              }}
            >
              !
            </div>

            <h1
              className="font-display"
              style={{
                margin: 0,
                fontSize: "clamp(1.5rem, 3vw, 2rem)",
                color: "var(--fg)",
                fontWeight: 800,
                letterSpacing: "-0.02em",
              }}
            >
              {title}
            </h1>

            <p
              style={{
                margin: "0.75rem auto 0",
                maxWidth: 420,
                color: "var(--fg-muted)",
                fontSize: "0.9rem",
                lineHeight: 1.6,
              }}
            >
              {description}
            </p>

            {error && (
              <p
                style={{
                  margin: "1rem auto 0",
                  maxWidth: 500,
                  padding: "0.75rem 1rem",
                  borderRadius: "0.75rem",
                  background: "color-mix(in srgb, var(--danger) 8%, transparent)",
                  border: "1px solid color-mix(in srgb, var(--danger) 20%, transparent)",
                  color: "var(--danger)",
                  fontSize: "0.78rem",
                  fontFamily: "monospace",
                  textAlign: "left",
                  overflow: "auto",
                  maxHeight: 120,
                }}
              >
                {formatUserErrorMessage(error)}
              </p>
            )}

            <div style={{ marginTop: "2rem", display: "flex", gap: "0.75rem", justifyContent: "center", flexWrap: "wrap" }}>
              {reset && (
                <Button onClick={reset}>
                  Try Again
                </Button>
              )}
              <Link href="/dashboard">
                <Button variant="outline">
                  Back to Dashboard
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
