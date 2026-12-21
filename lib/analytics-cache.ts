import { cacheRequests } from "@/lib/monitoring/metrics";
import { ANALYTICS_CACHE_TTL_SECONDS, type PlatformAnalyticsResponse } from "@/lib/analytics";
import { redis, type RedisStore } from "@/lib/services/redis";

export const ANALYTICS_CACHE_KEY = "analytics:platform:v1";
// Hash the lock into the same Redis Cluster slot as the existing cache key.
const LOCK_KEY = `{${ANALYTICS_CACHE_KEY}}:refresh`;
const LOCK_SECONDS = 30;

type Loader = () => Promise<PlatformAnalyticsResponse | null>;
type Result = { payload: PlatformAnalyticsResponse; cache: "hit" | "miss" } | null;

let memoryCache: { payload: PlatformAnalyticsResponse; expiresAt: number } | null = null;
let inFlight: Promise<Result> | undefined;

function parsePayload(value: string | null): PlatformAnalyticsResponse | null {
  if (!value) return null;
  try {
    const payload = JSON.parse(value);
    return payload?.success === true && payload.metrics && payload.generatedAt ? payload : null;
  } catch {
    return null;
  }
}

async function refresh(load: Loader): Promise<Result> {
  const payload = await load();
  if (!payload) return null;
  memoryCache = { payload, expiresAt: Date.now() + ANALYTICS_CACHE_TTL_SECONDS * 1000 };
  return { payload, cache: "miss" };
}

async function fromMemory(load: Loader): Promise<Result> {
  if (memoryCache && memoryCache.expiresAt > Date.now()) {
    return { payload: memoryCache.payload, cache: "hit" };
  }
  return refresh(load);
}

// A slow worker whose lease expired must neither overwrite a newer result
// nor release another worker's lock. Empty payloads only release the lock.
const FINISH_REFRESH = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
  if ARGV[2] ~= '' then redis.call('SET', KEYS[2], ARGV[2], 'EX', ARGV[3]) end
  return redis.call('DEL', KEYS[1])
`;

async function fromSharedCache(store: RedisStore, load: Loader): Promise<Result> {
  const token = crypto.randomUUID();
  const deadline = Date.now() + LOCK_SECONDS * 1000;
  let delay = 50;
  try {
    for (;;) {
      const cached = parsePayload(await store.get(ANALYTICS_CACHE_KEY));
      if (cached) return { payload: cached, cache: "hit" };
      if (await store.set(LOCK_KEY, token, { nx: true, ex: LOCK_SECONDS })) break;
      if (Date.now() >= deadline) return null;
      await new Promise((resolve) => setTimeout(resolve, delay));
      delay = Math.min(delay * 2, 500);
    }
  } catch {
    console.error("[analytics-cache] Shared cache unavailable, using local cache");
    return fromMemory(load);
  }

  let result: Result = null;
  try {
    // Another worker may have published between GET and SET NX.
    const cached = parsePayload(await store.get(ANALYTICS_CACHE_KEY).catch(() => null));
    if (cached) return { payload: cached, cache: "hit" };
    result = await refresh(load);
    return result;
  } finally {
    await store.eval(FINISH_REFRESH, [LOCK_KEY, ANALYTICS_CACHE_KEY], [
      token, result ? JSON.stringify(result.payload) : "", String(ANALYTICS_CACHE_TTL_SECONDS),
    ]).catch(() => console.error("[analytics-cache] Could not finish shared refresh"));
  }
}

/** Coalesce callers in this process, including while waiting for another instance. */
export function getOrLoadPlatformAnalytics(load: Loader): Promise<Result> {
  inFlight ??= (redis ? fromSharedCache(redis, load) : fromMemory(load)).finally(() => {
    inFlight = undefined;
  });
  return inFlight.then((result) => {
    if (result) cacheRequests.inc({ result: result.cache });
    return result;
  });
}

export function clearAnalyticsMemoryCacheForTests(): void {
  memoryCache = null;
}
