/** Avoid propagating URL parser errors that include database credentials. */
export function parseDatabaseUrl(value: string): URL {
  if (!/^postgres(ql)?:\/\//i.test(value) || !URL.canParse(value)) {
    throw new Error("Expected a postgres:// or postgresql:// database URL");
  }
  return new URL(value);
}

/** Resolve each endpoint independently unless the operator pins a driver. */
export function databaseDriver(url: URL): "pg" | "neon" {
  switch (process.env.DATABASE_DRIVER?.trim().toLowerCase()) {
    case "pg":
    case "postgres": // Existing self-hosted deployments.
      return "pg";
    case "neon":
      return "neon";
    case undefined:
    case "":
    case "auto":
      return /(^|\.)neon\.tech$/i.test(url.hostname) ? "neon" : "pg";
    default:
      throw new Error("DATABASE_DRIVER must be pg, neon or auto");
  }
}

function positiveInteger(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  // Node timers and PostgreSQL timeouts use signed 32-bit milliseconds.
  if (!/^\d+$/.test(raw) || value < 1 || value > 2_147_483_647) {
    throw new Error(`${name} must be a positive 32-bit integer`);
  }
  return value;
}

function usesTransactionPooler(url: URL): boolean {
  const flag = url.searchParams.get("pgbouncer");
  if (flag === "true" || flag === "false") return flag === "true";
  if (flag !== null) throw new Error("The pgbouncer URL parameter must be true or false");
  return url.port === "6432" || url.port === "6543" ||
    /(^|[.-])(pgbouncer|pooler)([.-]|$)/i.test(url.hostname);
}

/** Shared limits for node-postgres TCP and Neon WebSocket pools. */
export function poolOptions(url: URL) {
  const statementTimeout = positiveInteger("DB_STATEMENT_TIMEOUT_MS", 15_000);
  return {
    connectionString: url.href,
    max: positiveInteger("DB_POOL_MAX", 10),
    idleTimeoutMillis: positiveInteger("DB_IDLE_TIMEOUT_MS", 30_000),
    connectionTimeoutMillis: positiveInteger("DB_CONNECT_TIMEOUT_MS", 5_000),
    // PgBouncer can reject statement_timeout at startup. Set it on the
    // database role instead and allow server cancellation to arrive first.
    ...(usesTransactionPooler(url)
      ? { query_timeout: Math.min(statementTimeout + 1_000, 2_147_483_647) }
      : { statement_timeout: statementTimeout }),
  };
}
