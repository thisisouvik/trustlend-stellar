import { afterEach, describe, expect, it, vi } from "vitest";
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD, PHASE_PRODUCTION_SERVER } from "next/constants";
import { register } from "../../instrumentation";
import { sessionCookieOptions } from "@/lib/auth/session-config";
import nextConfig from "../../next.config";

async function getPolicy(phase: string = PHASE_PRODUCTION_BUILD) {
  const routes = await nextConfig(phase).headers!();
  return routes[0].headers.find(({ key }) => key === "Content-Security-Policy")!.value;
}

afterEach(() => vi.unstubAllEnvs());

describe("Content Security Policy", () => {
  it("uses configured wallet and RPC origins in production", async () => {
    vi.stubEnv("NEXT_PUBLIC_STELLAR_HORIZON_URL", "https://horizon.stellar.org");
    vi.stubEnv("NEXT_PUBLIC_SOROBAN_RPC_URL", "https://stellar.example.com/rpc?key=sample");
    vi.stubEnv("NEXT_PUBLIC_EVM_RPC_URL", "https://evm.example.com/rpc, https://evm.example.com/backup");
    vi.stubEnv("NEXT_PUBLIC_SOLANA_RPC_URL", "wss://solana.example.com:8443/rpc");
    vi.stubEnv("NEXT_PUBLIC_WALLETCONNECT_RELAY_URL", "wss://custom-relay.example.com");

    const csp = await getPolicy();
    const sources = csp.split("; ").find((directive) => directive.startsWith("connect-src "))!.split(" ");
    expect(sources).toEqual(expect.arrayContaining([
      "https://horizon.stellar.org",
      "https://stellar.example.com",
      "https://evm.example.com",
      "wss://solana.example.com:8443",
      "wss://custom-relay.example.com",
      "wss://relay.walletconnect.org",
    ]));
    expect(sources.filter((source) => source === "https://evm.example.com")).toHaveLength(1);
    expect(csp).not.toMatch(/unsafe-eval|testnet\.stellar\.org|key=sample/);
  });

  it("keeps the eval permission in development", async () => {
    expect(await getPolicy(PHASE_DEVELOPMENT_SERVER)).toMatch(/script-src[^;]*'unsafe-eval'/);
  });

  it.each(["https://*", "https://rpc.example.com;frame-src", "https://user:pass@rpc.example.com"])(
    "rejects an invalid CSP source (%s)",
    async (url) => {
      vi.stubEnv("NEXT_PUBLIC_EVM_RPC_URL", url);
      await expect(getPolicy()).rejects.toThrow("NEXT_PUBLIC_EVM_RPC_URL");
    },
  );
});

describe("session startup", () => {
  it.each([undefined, "too-short", "a".repeat(48), "xN8gRqTp0L3zk2Yv".repeat(3)])(
    "fails production startup with a missing or weak secret",
    (secret) => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("SESSION_SECRET", secret);
      expect(register).toThrow(/SESSION_SECRET/);
      expect(() => nextConfig(PHASE_PRODUCTION_SERVER)).toThrow(/SESSION_SECRET/);
    },
  );

  it("accepts a strong production secret and enables secure cookie attributes", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SESSION_SECRET", "ps7ReJxcYbA90pQkhzAnwX2K5f0vZurJS7mTD3cqLXN6M4cYQ8WLkRwDd2uFvPGM");
    expect(register).not.toThrow();
    expect(sessionCookieOptions()).toMatchObject({
      httpOnly: true, secure: true, sameSite: "lax", path: "/",
    });
    expect(sessionCookieOptions()).not.toHaveProperty("domain");
  });

  it("permits local development without a session secret", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("SESSION_SECRET", undefined);
    expect(register).not.toThrow();
    expect(sessionCookieOptions().secure).toBe(false);
  });
});
