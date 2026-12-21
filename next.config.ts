import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_SERVER } from "next/constants";
import { validateSessionEnvironment } from "./lib/auth/session-config";

/**
 * Origins the WalletConnect v2 stack talks to when a user connects a mobile
 * wallet by QR code (see lib/stellar/wallet.ts). Without these, the browser
 * blocks the relay socket and the pairing never completes.
 */
const WALLET_CONNECT_CONNECT_SRC = [
  // Relay websocket + its HTTPS fallback, on both the .org and legacy .com hosts
  "https://relay.walletconnect.org",
  "wss://relay.walletconnect.org",
  "https://relay.walletconnect.com",
  "wss://relay.walletconnect.com",
  // Reown AppKit: wallet registry, and its telemetry/analytics endpoint
  "https://api.web3modal.org",
  "https://explorer-api.walletconnect.com",
  "https://pulse.walletconnect.org",
];

/** Wallet and AppKit logo hosts used by the wallet picker. */
const WALLET_IMG_SRC = [
  "https://explorer-api.walletconnect.com",
  "https://api.web3modal.org",
  // StellarWalletsKit serves each module's product icon from here
  "https://stellar.creit.tech",
];

function configuredOrigins(name: string, value?: string): string[] {
  return (value ?? "").split(",").map((entry) => entry.trim()).filter(Boolean).map((entry) => {
    try {
      const endpoint = new URL(entry);
      if (
        !["https:", "wss:", "http:", "ws:"].includes(endpoint.protocol)
        || endpoint.username
        || endpoint.password
        || !/^(?:[a-z0-9.-]+|\[[0-9a-f:]+\])$/i.test(endpoint.hostname)
      ) {
        throw new Error();
      }
      return endpoint.origin;
    } catch {
      throw new Error(`${name} must contain valid HTTP(S) or WS(S) URLs without credentials`);
    }
  });
}

function contentSecurityPolicy(isDevelopment: boolean) {
  const env = process.env;
  const connectOrigins = new Set([
    ...configuredOrigins("NEXT_PUBLIC_STELLAR_HORIZON_URL",
      env.NEXT_PUBLIC_STELLAR_HORIZON_URL ?? "https://horizon-testnet.stellar.org"),
    ...configuredOrigins("NEXT_PUBLIC_SOROBAN_RPC_URL",
      env.NEXT_PUBLIC_SOROBAN_RPC_URL ?? "https://soroban-testnet.stellar.org"),
    ...configuredOrigins("NEXT_PUBLIC_STELLAR_FRIENDBOT_URL",
      env.NEXT_PUBLIC_STELLAR_FRIENDBOT_URL ?? "https://friendbot.stellar.org"),
    ...configuredOrigins("NEXT_PUBLIC_EVM_RPC_URL", env.NEXT_PUBLIC_EVM_RPC_URL),
    ...configuredOrigins("NEXT_PUBLIC_SOLANA_RPC_URL", env.NEXT_PUBLIC_SOLANA_RPC_URL),
    ...configuredOrigins("NEXT_PUBLIC_WALLETCONNECT_RELAY_URL", env.NEXT_PUBLIC_WALLETCONNECT_RELAY_URL),
    ...WALLET_CONNECT_CONNECT_SRC,
  ]);
  const devEval = isDevelopment ? " 'unsafe-eval'" : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${devEval}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    ["connect-src 'self'", ...connectOrigins].join(" "),
    ["img-src 'self' data: blob:", ...WALLET_IMG_SRC].join(" "),
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

const securityHeaders = [
  // Prevent clickjacking — only allow iframes from same origin
  { key: "X-Frame-Options", value: "DENY" },
  // Prevent MIME type sniffing attacks
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Block XSS reflected attacks in legacy browsers
  { key: "X-XSS-Protection", value: "1; mode=block" },
  // Control what referrer info is sent
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Restrict browser features
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  // Force HTTPS for 1 year (preload-ready)
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains; preload" },
];

export default function nextConfig(phase: string): NextConfig {
  // next start loads the config before it can serve requests. The startup
  // hook also validates deployments that load a precompiled config.
  if (phase === PHASE_PRODUCTION_SERVER) validateSessionEnvironment();

  return {
    experimental: { serverActions: { bodySizeLimit: "11mb" } },
    ...(process.env.NEXT_OUTPUT === "standalone" ? { output: "standalone" as const } : {}),
    async headers() {
      return [
        {
          source: "/(.*)",
          headers: [
            {
              key: "Content-Security-Policy",
              value: contentSecurityPolicy(phase === PHASE_DEVELOPMENT_SERVER),
            },
            ...securityHeaders,
          ],
        },
      ];
    },
  };
}
