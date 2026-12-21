import { randomUUID } from "node:crypto";
import type Redis from "ioredis";

const ttl = 60_000;
const renew = "if redis.call('get',KEYS[1]) == ARGV[1] then return redis.call('pexpire',KEYS[1],ARGV[2]) end return 0";
const release = "if redis.call('get',KEYS[1]) == ARGV[1] then return redis.call('del',KEYS[1]) end return 0";

// BullMQ locks individual deliveries. This lease also excludes adjacent ticks
// of the same keeper across replicas, including during long batches.
export async function withLease(redis: Pick<Redis, "set" | "eval">, name: string,
  task: (signal: AbortSignal) => Promise<void>) {
  const key = "trustlend:lease:" + name;
  const owner = randomUUID();
  if (!await redis.set(key, owner, "PX", ttl, "NX")) return false;
  const controller = new AbortController();
  let expiry = setTimeout(() => controller.abort(), ttl);
  const timer = setInterval(async () => {
    const started = Date.now();
    try {
      const ok = await redis.eval(renew, 1, key, owner, ttl);
      if (!ok) controller.abort();
      if (!controller.signal.aborted) {
        clearTimeout(expiry);
        expiry = setTimeout(() => controller.abort(), ttl - (Date.now() - started));
      }
    } catch {
      controller.abort();
    }
  }, ttl / 3);
  try {
    await task(controller.signal);
    controller.signal.throwIfAborted();
    return true;
  } finally {
    clearTimeout(expiry);
    clearInterval(timer);
    controller.abort();
    await redis.eval(release, 1, key, owner);
  }
}
