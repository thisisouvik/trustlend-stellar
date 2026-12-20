import { Redis as UpstashRedis } from "@upstash/redis";
import Redis from "ioredis";

const TIMEOUT_MS = 1_500;

export interface RedisStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, options: { ex: number; nx?: boolean }): Promise<string | null>;
  eval(script: string, keys: string[], args: string[]): Promise<unknown>;
  ping(): Promise<string>;
}

function tcpStore(url: string | undefined): RedisStore {
  if (url && (!URL.canParse(url) || !/^rediss?:\/\//i.test(url) || !new URL(url).hostname)) {
    throw new Error("REDIS_URL must use redis:// or rediss:// with a hostname");
  }

  // Share one connection per runtime. After a disconnect the next command
  // opens a fresh connection without replaying a possibly applied operation.
  let connection: Redis | undefined;
  function client() {
    if (!connection || connection.status === "end") {
      const options = {
        connectTimeout: TIMEOUT_MS,
        commandTimeout: TIMEOUT_MS,
        retryStrategy: () => null,
        autoResendUnfulfilledCommands: false,
        lazyConnect: true,
      };
      connection = url
        ? new Redis(url, options)
        : new Redis({
            ...options,
            host: process.env.VALKEY_HOST,
            port: Number(process.env.VALKEY_PORT || 6379),
            password: process.env.VALKEY_PASSWORD,
          });
      connection.on("error", () => console.error("[redis] TCP connection failed"));
    }
    return connection;
  }

  return {
    get: (key) => client().get(key),
    set: (key, value, { ex, nx }) => nx
      ? client().set(key, value, "EX", ex, "NX")
      : client().set(key, value, "EX", ex),
    eval: (script, keys, args) => client().eval(script, keys.length, ...keys, ...args),
    ping: () => client().ping(),
  };
}

function createStore(): RedisStore | null {
  const url = process.env.REDIS_URL?.trim();
  if (url || process.env.VALKEY_HOST) return tcpStore(url);

  const restUrl = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!restUrl || !token) return null;
  const client = new UpstashRedis({
    url: restUrl,
    token,
    automaticDeserialization: false,
    retry: false,
    signal: () => AbortSignal.timeout(TIMEOUT_MS),
  });
  return {
    get: (key) => client.get<string>(key),
    set: (key, value, { ex, nx }) => client.set(key, value, nx ? { ex, nx: true } : { ex }),
    eval: (script, keys, args) => client.eval(script, keys, args),
    ping: () => client.ping(),
  };
}

export const redis = createStore();

export interface RateLimitResult {
  success: boolean;
  limit: number;
  remaining: number;
  reset: number;
}

// Use the store clock across instances. Only admitted requests occupy the
// sorted set, so each bucket has at most 'limit' members even under load.
const SLIDING_WINDOW = `
  local t = redis.call('TIME')
  local now = t[1] * 1000 + math.floor(t[2] / 1000)
  local window = tonumber(ARGV[1])
  local limit = tonumber(ARGV[2])
  redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
  local count = redis.call('ZCARD', KEYS[1])
  local allowed = 0
  if count < limit then
    redis.call('ZADD', KEYS[1], now, ARGV[3])
    redis.call('PEXPIRE', KEYS[1], window)
    count = count + 1
    allowed = 1
  end
  local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  return {allowed, limit - count, tonumber(oldest[2]) + window}
`;

export async function slidingWindow(
  store: RedisStore, identifier: string, limit: number, windowMs: number,
): Promise<RateLimitResult> {
  const result = await store.eval(
    SLIDING_WINDOW,
    [`trustlend:sliding:${windowMs}:${limit}:${identifier}`],
    [String(windowMs), String(limit), crypto.randomUUID()],
  );
  if (!Array.isArray(result) || result.length !== 3 || !result.every(Number.isSafeInteger)) {
    throw new Error("Unexpected sliding window response");
  }
  return { success: result[0] === 1, limit, remaining: result[1], reset: result[2] };
}
