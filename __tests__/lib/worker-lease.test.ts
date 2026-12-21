import { expect, it, vi } from "vitest";
import { withLease } from "@/lib/worker/lease";

it("coalesces overlapping ticks", async () => {
  const task = vi.fn();
  const redis = { set: vi.fn().mockResolvedValue(null), eval: vi.fn() };
  expect(await withLease(redis, "payment-due", task)).toBe(false);
  expect(task).not.toHaveBeenCalled();
  expect(redis.eval).not.toHaveBeenCalled();
});

it("renews using the owner token, aborts on lease loss and conditionally releases", async () => {
  vi.useFakeTimers();
  try {
    const redis = { set: vi.fn().mockResolvedValue("OK"), eval: vi.fn().mockResolvedValue(0) };
    await expect(withLease(redis, "liquidation", async (signal) => {
      await vi.advanceTimersByTimeAsync(20_000);
      expect(signal.aborted).toBe(true);
    })).rejects.toThrow();
    const [key, owner] = redis.set.mock.calls[0];
    expect(redis.set).toHaveBeenCalledWith(key, owner, "PX", 60000, "NX");
    expect(redis.eval).toHaveBeenCalledWith(expect.stringContaining("pexpire"), 1, key, owner, 60000);
    expect(redis.eval).toHaveBeenCalledWith(expect.stringContaining("del"), 1, key, owner);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
