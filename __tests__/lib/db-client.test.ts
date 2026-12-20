import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NeonHttpDatabase } from "drizzle-orm/neon-http";
import { NeonDatabase } from "drizzle-orm/neon-serverless";
import { NodePgDatabase } from "drizzle-orm/node-postgres";

const POSTGRES = "postgresql://app:password@localhost:5432/trustlend";
const NEON = "postgres://app:password@ep-demo-pooler.us-east-1.aws.neon.tech/trustlend?sslmode=require";

// Construct real Drizzle adapters and lazy pools without opening sockets.
beforeEach(() => {
  vi.resetModules();
  for (const key of [
    "DATABASE_URL", "DATABASE_DRIVER", "READ_DATABASE_URL", "DB_POOL_MAX",
    "DB_IDLE_TIMEOUT_MS", "DB_CONNECT_TIMEOUT_MS", "DB_STATEMENT_TIMEOUT_MS",
  ]) {
    vi.stubEnv(key, undefined);
  }
});

afterEach(() => vi.unstubAllEnvs());

describe("database handles", () => {
  it.each([undefined, "  "])("keeps the empty state without a primary (%j)", async (primary) => {
    vi.stubEnv("DATABASE_URL", primary);
    vi.stubEnv("READ_DATABASE_URL", POSTGRES);
    const db = await import("@/lib/db/client");
    expect(db.isDatabaseConfigured()).toBe(false);
    expect(db.getDb()).toBeNull();
    expect(db.getPooledDb()).toBeNull();
    expect(db.getReadDb()).toBeNull();
    expect(db.requireDb).toThrow(db.DatabaseNotConfiguredError);
  });

  it("shares one bounded PostgreSQL pool even when transactions initialize first", async () => {
    vi.stubEnv("DATABASE_URL", POSTGRES);
    const db = await import("@/lib/db/client");
    const pooled = db.getPooledDb();
    expect(pooled).toBeInstanceOf(NodePgDatabase);
    expect(pooled).toMatchObject({
      $client: { options: {
        connectionString: POSTGRES, max: 10, connectionTimeoutMillis: 5000,
        idleTimeoutMillis: 30000, statement_timeout: 15000,
      } },
    });
    expect(db.isDatabaseConfigured()).toBe(true);
    expect(db.getDb()).toBe(pooled);
    expect(db.requireDb()).toBe(pooled);
    expect(db.getReadDb()).toBe(pooled);
  });

  it.each(["pg", "postgres"])("honors the %s override even on a Neon URL", async (driver) => {
    vi.stubEnv("DATABASE_DRIVER", driver);
    vi.stubEnv("DATABASE_URL", NEON);
    const db = await import("@/lib/db/client");
    const primary = db.getDb();
    expect(primary).toBeInstanceOf(NodePgDatabase);
    expect(db.getPooledDb()).toBe(primary);
  });

  it.each([[undefined, NEON], ["neon", POSTGRES]])(
    "uses separate cached Neon HTTP and WebSocket handles with driver %s",
    async (driver, url) => {
      vi.stubEnv("DATABASE_DRIVER", driver);
      vi.stubEnv("DATABASE_URL", url);
      vi.stubEnv("DB_POOL_MAX", "4");
      const db = await import("@/lib/db/client");
      const primary = db.getDb();
      const pooled = db.getPooledDb();
      expect(primary).toBeInstanceOf(NeonHttpDatabase);
      expect(pooled).toBeInstanceOf(NeonDatabase);
      expect(pooled).toMatchObject({ $client: { options: { max: 4, connectionString: url } } });
      expect(db.getDb()).toBe(primary);
      expect(db.getPooledDb()).toBe(pooled);
    },
  );

  it("detects the hostname independently for the replica and keeps writes on the primary", async () => {
    vi.stubEnv("DATABASE_DRIVER", "auto");
    vi.stubEnv("DATABASE_URL", NEON);
    const replicaUrl = "postgres://app:password@neon.tech.example.org/trustlend";
    vi.stubEnv("READ_DATABASE_URL", replicaUrl);
    const db = await import("@/lib/db/client");
    const replica = db.getReadDb();
    expect(replica).toBeInstanceOf(NodePgDatabase);
    expect(replica).toMatchObject({ $client: { options: { connectionString: replicaUrl } } });
    expect(db.getReadDb()).toBe(replica);
    expect(db.getDb()).toBeInstanceOf(NeonHttpDatabase);
    expect(db.getPooledDb()).toBeInstanceOf(NeonDatabase);
  });

  it.each([" ", POSTGRES])("reuses the primary for an empty or identical replica URL (%s)", async (url) => {
    vi.stubEnv("DATABASE_URL", POSTGRES);
    vi.stubEnv("READ_DATABASE_URL", url);
    const db = await import("@/lib/db/client");
    expect(db.getReadDb()).toBe(db.getDb());
  });

  it("uses independent TCP pools for distinct read and write endpoints", async () => {
    vi.stubEnv("DATABASE_URL", POSTGRES);
    vi.stubEnv("READ_DATABASE_URL", POSTGRES.replace("localhost", "replica"));
    const db = await import("@/lib/db/client");
    expect(db.getReadDb()).not.toBe(db.getDb());
    expect(db.getPooledDb()).toBe(db.getDb());
  });

  it.each(["pgbouncer:5432/db", "db:6432/db", "db:6543/db", "proxy:5432/db?pgbouncer=true"])(
    "avoids unsupported startup parameters at %s",
    async (host) => {
      vi.stubEnv("DATABASE_URL", `postgres://app:password@${host}`);
      vi.stubEnv("DB_POOL_MAX", "5");
      vi.stubEnv("DB_CONNECT_TIMEOUT_MS", "700");
      vi.stubEnv("DB_IDLE_TIMEOUT_MS", "2000");
      vi.stubEnv("DB_STATEMENT_TIMEOUT_MS", "8000");
      const { getDb } = await import("@/lib/db/client");
      const db = getDb();
      expect(db).toMatchObject({
        $client: { options: { max: 5, connectionTimeoutMillis: 700, idleTimeoutMillis: 2000, query_timeout: 9000 } },
      });
      expect(db).not.toHaveProperty("$client.options.statement_timeout");
    },
  );

  it.each([
    ["DATABASE_DRIVER", "unknown"],
    ["DB_POOL_MAX", "0"],
    ["DB_CONNECT_TIMEOUT_MS", "-1"],
    ["DB_IDLE_TIMEOUT_MS", "500ms"],
    ["DB_STATEMENT_TIMEOUT_MS", "2147483648"],
  ])("rejects invalid %s instead of silently disabling limits", async (name, value) => {
    vi.stubEnv("DATABASE_URL", POSTGRES);
    vi.stubEnv(name, value);
    const { getDb } = await import("@/lib/db/client");
    expect(getDb).toThrow(name);
  });

  it("rejects malformed URLs without including credentials in the error", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://app:private@localhost:bad-port/db");
    const { getDb } = await import("@/lib/db/client");
    expect(getDb).toThrow("Expected a postgres:// or postgresql:// database URL");
    expect(getDb).not.toThrow(/private/);
  });
});
