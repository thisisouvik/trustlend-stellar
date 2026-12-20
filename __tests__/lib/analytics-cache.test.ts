import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildPlatformAnalyticsResponse, ANALYTICS_CACHE_TTL_SECONDS } from "@/lib/analytics";
import {
  ANALYTICS_CACHE_KEY,
  clearAnalyticsMemoryCacheForTests,
  getOrLoadPlatformAnalytics,
} from "@/lib/analytics-cache";

const store = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), eval: vi.fn() }));
vi.mock("@/lib/services/redis", () => ({ redis: store }));

const payload = buildPlatformAnalyticsResponse({
  tvl: 100, activeUsers: 5, totalRepaid: 20, platformYields: 3, cumulativeTransactionVolume: 75,
});

describe("platform analytics refresh", () => {
  beforeEach(() => {
    clearAnalyticsMemoryCacheForTests();
    store.get.mockReset().mockResolvedValue(null);
    store.set.mockReset().mockResolvedValue("OK");
    store.eval.mockReset().mockResolvedValue(1);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("shares one refresh, publishes with the lock token and applies the analytics TTL", async () => {
    const load = vi.fn().mockResolvedValue(payload);
    const results = await Promise.all(Array.from({ length: 20 }, () => getOrLoadPlatformAnalytics(load)));
    expect(results.every((result) => result?.payload === payload)).toBe(true);
    expect(load).toHaveBeenCalledOnce();
    expect(store.set).toHaveBeenCalledOnce();
    const [lock, token, options] = store.set.mock.calls[0];
    expect(options).toEqual({ nx: true, ex: 30 });
    expect(store.eval).toHaveBeenCalledWith(expect.any(String), [lock, ANALYTICS_CACHE_KEY],
      [token, JSON.stringify(payload), String(ANALYTICS_CACHE_TTL_SECONDS)]);
  });

  it("waits for another instance to publish without taking its lock", async () => {
    vi.useFakeTimers();
    store.set.mockResolvedValue(null);
    store.get.mockResolvedValueOnce(null).mockResolvedValue(JSON.stringify(payload));
    const load = vi.fn();
    const request = getOrLoadPlatformAnalytics(load);
    await vi.advanceTimersByTimeAsync(50);
    await expect(request).resolves.toEqual({ payload, cache: "hit" });
    expect(load).not.toHaveBeenCalled();
    expect(store.eval).not.toHaveBeenCalled();
  });

  it("rechecks the cache after acquiring the lock to avoid racing a completed refresh", async () => {
    store.get.mockResolvedValueOnce(null).mockResolvedValueOnce(JSON.stringify(payload));
    const load = vi.fn();
    await expect(getOrLoadPlatformAnalytics(load)).resolves.toEqual({ payload, cache: "hit" });
    expect(load).not.toHaveBeenCalled();
    expect(store.eval.mock.calls[0][2][1]).toBe("");
  });

  it("releases a failed refresh without caching the error and lets callers retry", async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error("database unavailable")).mockResolvedValue(payload);
    await expect(getOrLoadPlatformAnalytics(load)).rejects.toThrow("database unavailable");
    expect(store.eval.mock.calls[0][2][1]).toBe("");
    await expect(getOrLoadPlatformAnalytics(load)).resolves.toEqual({ payload, cache: "miss" });
    expect(store.set.mock.calls[0][1]).not.toBe(store.set.mock.calls[1][1]);
  });

  it("coalesces local requests during a store outage and expires the fallback", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    store.get.mockRejectedValue(new Error("offline"));
    const load = vi.fn().mockResolvedValue(payload);
    await Promise.all([getOrLoadPlatformAnalytics(load), getOrLoadPlatformAnalytics(load)]);
    await expect(getOrLoadPlatformAnalytics(load)).resolves.toEqual({ payload, cache: "hit" });
    expect(load).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(ANALYTICS_CACHE_TTL_SECONDS * 1_000);
    await getOrLoadPlatformAnalytics(load);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
