import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/stellar/wallet", () => ({ signTransactionWithWallet: vi.fn() }));

const mocks = vi.hoisted(() => ({
  tcp: vi.fn(),
  rest: vi.fn(),
  get: vi.fn(),
  set: vi.fn(),
  eval: vi.fn(),
}));
vi.mock("ioredis", () => ({
  default: class {
    constructor(...args: unknown[]) { mocks.tcp(...args); }
    on = vi.fn();
    get = mocks.get;
    set = mocks.set;
    eval = mocks.eval;
  },
}));
vi.mock("@upstash/redis", () => ({
  Redis: class {
    constructor(...args: unknown[]) { mocks.rest(...args); }
    get = mocks.get;
    set = mocks.set;
    eval = mocks.eval;
  },
}));

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  for (const name of ["REDIS_URL", "VALKEY_HOST", "VALKEY_PORT", "VALKEY_PASSWORD",
    "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"]) {
    vi.stubEnv(name, undefined);
  }
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("shared Redis store", () => {
  it("uses local fallback when no shared provider is configured", async () => {
    const { redis } = await import("@/lib/services/redis");
    expect(redis).toBeNull();
  });

  it("prioritizes REDIS_URL, reuses a lazy connection and normalizes the Lua response", async () => {
    const url = "rediss://user:test@cache.example.com:6380/2";
    vi.stubEnv("REDIS_URL", url);
    vi.stubEnv("VALKEY_HOST", "legacy");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.com");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "token");
    const { redis, slidingWindow } = await import("@/lib/services/redis");
    expect(mocks.tcp).not.toHaveBeenCalled();
    await redis!.set("lock", "owner", { ex: 30, nx: true });
    expect(mocks.set).toHaveBeenCalledWith("lock", "owner", "EX", 30, "NX");
    mocks.eval.mockResolvedValue([0, 0, 123456]);
    await expect(slidingWindow(redis!, "route:1", 5, 60_000)).resolves.toEqual({
      success: false, limit: 5, remaining: 0, reset: 123456,
    });
    expect(mocks.eval).toHaveBeenCalledWith(expect.any(String), 1, "trustlend:sliding:60000:5:route:1",
      "60000", "5", expect.any(String));
    expect(mocks.tcp).toHaveBeenCalledOnce();
    expect(mocks.tcp).toHaveBeenCalledWith(url, expect.objectContaining({ lazyConnect: true }));
    expect(mocks.rest).not.toHaveBeenCalled();
  });

  it("keeps the legacy Compose Valkey settings working", async () => {
    vi.stubEnv("VALKEY_HOST", "valkey");
    vi.stubEnv("VALKEY_PORT", "6380");
    vi.stubEnv("VALKEY_PASSWORD", "example");
    const { redis } = await import("@/lib/services/redis");
    await redis!.get("example");
    expect(mocks.tcp).toHaveBeenCalledWith(expect.objectContaining({
      host: "valkey", port: 6380, password: "example",
    }));
  });

  it("adapts Upstash REST to the same lock and sliding-window operations", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.com");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "token");
    const { redis, slidingWindow } = await import("@/lib/services/redis");
    await redis!.set("lock", "owner", { ex: 30, nx: true });
    expect(mocks.set).toHaveBeenCalledWith("lock", "owner", { ex: 30, nx: true });
    mocks.eval.mockResolvedValue([1, 4, 123456]);
    await expect(slidingWindow(redis!, "route:1", 5, 60_000)).resolves.toMatchObject({
      success: true, remaining: 4, reset: 123456,
    });
    expect(mocks.eval).toHaveBeenCalledWith(expect.any(String),
      ["trustlend:sliding:60000:5:route:1"], ["60000", "5", expect.any(String)]);
    expect(mocks.tcp).not.toHaveBeenCalled();
  });

  it("rejects invalid URLs instead of silently losing shared limits", async () => {
    vi.stubEnv("REDIS_URL", "https://example.com");
    await expect(import("@/lib/services/redis")).rejects.toThrow(/REDIS_URL/);
  });

  it("keeps enforcing the local identity limit when shared checks fail", async () => {
    vi.stubEnv("REDIS_URL", "redis://cache:6379");
    mocks.eval.mockRejectedValue(new Error("offline"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { enforceIdentityRateLimit } = await import("@/lib/rate-limit");
    const hit = () => enforceIdentityRateLimit("test", "wallet", { window: "1 m", limit: 1 });
    expect(await hit()).toBeNull();
    expect((await hit())?.status).toBe(429);
    expect(log).toHaveBeenCalled();
  });

  it("switches the contract cache namespace after invalidation", async () => {
    vi.stubEnv("REDIS_URL", "redis://cache:6379");
    const { invalidateContractCache, simulateContractCall } = await import("@/lib/stellar/soroban");
    await invalidateContractCache("contract");
    const [key, version] = mocks.set.mock.calls[0];
    expect(key).toBe("soroban-version:contract");
    mocks.get.mockResolvedValueOnce(version).mockResolvedValueOnce('{"__bigint":"42"}');
    await expect(simulateContractCall({
      contractId: "contract", method: "balance", args: [], callerAddress: "account",
    })).resolves.toBe(42n);
    expect(mocks.get).toHaveBeenNthCalledWith(1, key);
    expect(mocks.get).toHaveBeenNthCalledWith(2, `soroban-cache:contract:${version}:balance:`);
  });
});
