# API Rate Limiting

All public-facing API routes are rate limited to protect backend services from
brute-force attacks, scraping and misconfigured clients.

## Two layers

| Layer | Scope | Limit | Enforced in |
| --- | --- | --- | --- |
| **Global ceiling** | Every `/api/*` request, keyed by client IP | **100 requests / minute / IP** | [`proxy.ts`](../proxy.ts) — before the request reaches a handler |
| **Per-route policy** | One endpoint, keyed by client IP | Stricter, endpoint-specific (e.g. `POST /api/loans/apply` → 5 per 10 min) | `enforceRouteRateLimit()` at the top of each route handler |

The two layers use independent counters, so an expensive endpoint stays tightly
capped even when the caller is well under the global ceiling.

## Exceeding a limit

Requests over the limit are rejected with **HTTP 429** before any database or
Stellar network work is performed:

```http
HTTP/1.1 429 Too Many Requests
Retry-After: 37
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 0
X-RateLimit-Reset: 1735689600000

{ "error": "Too many requests, please slow down." }
```

## Shared storage

Configure the same backend on every instance. The app selects the first
configured option in this order.

1. `REDIS_URL` for Valkey or Redis over TCP. Use `redis://localhost:6379/0`
   locally or `rediss://user:password@host:6380/0` for TLS. URL-encode credentials.
2. `VALKEY_HOST` with optional `VALKEY_PORT` (default 6379) and
   `VALKEY_PASSWORD` for existing Compose deployments.
3. `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` for Upstash REST.

The limiter uses one atomic Lua script per request. It uses the store clock
to remove expired entries from a sorted set and records a unique entry for
each accepted request. Rejected requests leave the reset time unchanged.
The oldest accepted request determines when the next slot becomes available.

The store must support Lua scripts, sorted sets, `TIME`, key expiry and
ordinary string commands. The readiness endpoint checks `PING`. Without a
configured provider, each process keeps its own cache and up to 10,000 rate
limit buckets. When the shared store fails, the app logs the failure and
uses this local fallback. Limits and cache entries can diverge across
instances during an outage.

## Analytics cache

The analytics endpoint shares results for one hour. Concurrent requests in
one process share a single refresh. Across processes, one worker holds a
30-second lock while the others wait for the cached result. Only the current
lock owner can publish a result or release the lock. An abandoned lock expires
automatically. Failed queries never populate the cache.

## Client IP resolution

The caller is identified from the first present header of
`x-vercel-ip-address` → `cf-connecting-ip` → `x-vercel-forwarded-for` →
`x-real-ip` → `x-forwarded-for` (first hop of the chain). Platform-injected
headers are preferred because a client cannot forge them.

## Bypass

Two escape hatches skip rate limiting entirely — see [`.env.example`](../.env.example):

- `Authorization: Bearer <ADMIN_SECRET_KEY>` — trusted internal/admin callers.
- `RATE_LIMIT_WHITELIST` — comma-separated IPs (uptime probes, Prometheus scrapers).

## Adding a policy to a new route

Register the limit in `ROUTE_POLICIES` (or `ROUTE_PATTERN_POLICIES` for dynamic
segments) in [`lib/rate-limit.ts`](../lib/rate-limit.ts), then guard the handler:

```ts
export async function POST(request: NextRequest) {
  const rateLimited = await enforceRouteRateLimit(request);
  if (rateLimited) return rateLimited;

  // ...handler logic
}
```

Routes with no explicit policy fall back to **20 requests / minute / IP**.
Scheduler (`/api/cron/*`) and anchor-callback (`/api/webhooks/*`) endpoints are
deliberately left to the global ceiling only — they authenticate with a shared
secret or a verified signature, and a per-route cap could drop legitimate
scheduled runs or provider retries.
