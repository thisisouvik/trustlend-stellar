/**
 * lib/db/client.ts
 *
 * Drizzle database access for hosted Neon and self-hosted PostgreSQL.
 *
 * PostgreSQL shares a TCP pool for queries and transactions. Neon uses HTTP
 * for queries and a lazy WebSocket pool for transactions. All handles return
 * null without DATABASE_URL so pages can render their empty states.
 *
 * SERVER-ONLY. Never import from a client component. (Not guarded with the
 * `server-only` package because keeper scripts and vitest import this too.)
 */

import { observePool } from "@/lib/monitoring/metrics";
import { neon, neonConfig, Pool } from "@neondatabase/serverless";
import { drizzle as drizzleHttp } from "drizzle-orm/neon-http";
import { drizzle as drizzleWs } from "drizzle-orm/neon-serverless";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { Pool as PgPool } from "pg";
import { databaseDriver, parseDatabaseUrl, poolOptions } from "./config";
import * as schema from "./schema";

interface QueryRows<Row> {
  rows: Row[];
}

interface QueryResult extends PgQueryResultHKT {
  type: QueryRows<this["row"]>;
}

export type Db = PgDatabase<QueryResult, typeof schema>;
export type PooledDb = Db;

let queryDb: Db | undefined;
let pooledDb: PooledDb | undefined;
let readDb: Db | undefined;

/** True when the database is configured. */
export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

function logPoolError(error: Error) {
  console.error("[postgres] Idle connection error:", error.message);
}

function createQueryDb(url: URL, name: "primary" | "replica" = "primary"): Db {
  if (databaseDriver(url) === "neon") return drizzleHttp(neon(url.href), { schema });
  const options = poolOptions(url);
  const pool = new PgPool(options);
  observePool(name, pool, options.max);
  pool.on("error", logPoolError);
  return drizzlePg(pool, { schema });
}

/** Primary queries, including writes and reads that need current data. */
export function getDb(): Db | null {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;
  queryDb ??= createQueryDb(parseDatabaseUrl(url));
  return queryDb;
}

/** Only for reads that tolerate replica lag. Never used for transactions. */
export function getReadDb(): Db | null {
  const primary = process.env.DATABASE_URL?.trim();
  if (!primary) return null;
  const replica = process.env.READ_DATABASE_URL?.trim();
  if (!replica || replica === primary) return getDb();
  readDb ??= createQueryDb(parseDatabaseUrl(replica), "replica");
  return readDb;
}

/** Primary transaction handle for interactive transactions and scripts. */
export function getPooledDb(): PooledDb | null {
  const primary = process.env.DATABASE_URL?.trim();
  if (!primary) return null;
  if (pooledDb) return pooledDb;
  const url = parseDatabaseUrl(primary);
  if (databaseDriver(url) === "pg") {
    queryDb ??= createQueryDb(url);
    pooledDb = queryDb;
    return pooledDb;
  }
  // Node < 22 has no global WebSocket; the `ws` package is pulled in by
  // @neondatabase/serverless when needed. Vercel's runtime provides one.
  if (typeof WebSocket === "undefined") {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    neonConfig.webSocketConstructor = require("ws");
  }
  const options = poolOptions(url);
  const pool = new Pool(options);
  observePool("transactions", pool, options.max);
  pool.on("error", logPoolError);
  pooledDb = drizzleWs(pool, { schema });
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
