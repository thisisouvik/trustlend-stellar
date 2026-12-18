import { Redis } from "@upstash/redis";
import { commandValkey, isValkeyConfigured } from "./valkey";

export const upstashRedis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? new Redis({
        url: process.env.UPSTASH_REDIS_REST_URL,
        token: process.env.UPSTASH_REDIS_REST_TOKEN,
      })
    : null;

export const redis = isValkeyConfigured() ? {
  get: (key: string) => commandValkey("GET", key),
  set: (key: string, value: string, options: { ex: number }) =>
    commandValkey("SET", key, value, "EX", String(options.ex)),
} : upstashRedis;
