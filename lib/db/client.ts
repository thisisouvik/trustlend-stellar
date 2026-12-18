/**
 * lib/db/client.ts
 *
 * Drizzle database access for hosted Neon and self-hosted PostgreSQL.
 *
 * - `getDb()` — HTTP driver. One round-trip per query, no connection to keep
 *   alive: the right choice for Vercel serverless / edge handlers and for the
 *   vast majority of reads and single-statement writes.
 * - `getPooledDb()` — WebSocket pool driver. Required for interactive
 *   transactions (`db.transaction(...)`), including referral attribution, and
 *   for long-running scripts (keepers, backfills) that issue many statements.
 *
 * Set DATABASE_DRIVER=postgres to use a shared TCP pool for both handles.
 * Both return `null` when DATABASE_URL is not configured so callers can degrade
 * gracefully (the app renders an empty dashboard instead of crashing at build
 * time, matching the previous behaviour when Supabase env was absent).
 *
 * SERVER-ONLY. Never import from a client component. (Not guarded with the
 * `server-only` package because keeper scripts and vitest import this too.)
 */

import { neon, neonConfig, Pool } from "@neondatabase/serverless";
import { drizzle as drizzleHttp } from "drizzle-orm/neon-http";
import { drizzle as drizzleWs } from "drizzle-orm/neon-serverless";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { Pool as PgPool } from "pg";
import * as schema from "./schema";

interface QueryRows<Row> {
  rows: Row[];
}

interface QueryResult extends PgQueryResultHKT {
  type: QueryRows<this["row"]>;
}

export type Db = PgDatabase<QueryResult, typeof schema>;
export type PooledDb = Db;

let queryDb: Db | null | undefined;
let pooledDb: PooledDb | null | undefined;
let tcpDb: Db | undefined;

function databaseUrl(): string | null {
  const url = process.env.DATABASE_URL;
  return url && url.trim().length > 0 ? url : null;
}

/** True when the database is configured. */
export function isDatabaseConfigured(): boolean {
  return databaseUrl() !== null;
}

function postgresDb(url: string): Db {
  if (!tcpDb) {
    const pool = new PgPool({
      connectionString: url,
      max: 10,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 30_000,
    });
    pool.on("error", (error) => console.error("[postgres] Idle connection error:", error.message));
    tcpDb = drizzlePg(pool, { schema });
  }
  return tcpDb;
}

/** Drizzle query handle. Cached per runtime. */
export function getDb(): Db | null {
  if (queryDb !== undefined) return queryDb;
  const url = databaseUrl();
  if (!url) {
    queryDb = null;
    return null;
  }
  queryDb = process.env.DATABASE_DRIVER === "postgres"
    ? postgresDb(url)
    : drizzleHttp(neon(url), { schema });
  return queryDb;
}

/** Drizzle transaction handle — use for transactions and scripts. */
export function getPooledDb(): PooledDb | null {
  if (pooledDb !== undefined) return pooledDb;
  const url = databaseUrl();
  if (!url) {
    pooledDb = null;
    return null;
  }
  if (process.env.DATABASE_DRIVER === "postgres") {
    pooledDb = postgresDb(url);
    return pooledDb;
  }
  // Node < 22 has no global WebSocket; the `ws` package is pulled in by
  // @neondatabase/serverless when needed. Vercel's runtime provides one.
  if (typeof WebSocket === "undefined") {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    neonConfig.webSocketConstructor = require("ws");
  }
  pooledDb = drizzleWs(new Pool({ connectionString: url }), { schema });
  return pooledDb;
}

/**
 * Like `getDb()` but throws a descriptive error instead of returning null.
 * Use in API routes where "database not configured" is a hard 503.
 */
export function requireDb(): Db {
  const db = getDb();
  if (!db) {
    throw new DatabaseNotConfiguredError();
  }
  return db;
}

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super("Database is not configured (DATABASE_URL is missing).");
    this.name = "DatabaseNotConfiguredError";
  }
}

export { schema };
