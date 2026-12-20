import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import type { AnyDb } from "@/lib/db/pools";

const mockGetDb = vi.fn();

vi.mock("@/lib/db/client", () => ({
  getDb: () => mockGetDb(),
}));
vi.mock("@/lib/rate-limit", () => ({
  enforceRouteRateLimit: vi.fn().mockResolvedValue(null),
}));

import { GET } from "@/app/api/pools/route";
import { encodeKeysetCursor, decodeKeysetCursor, InvalidCursorError } from "@/lib/db/pagination";
import { fetchAdminDashboardPools, fetchPools } from "@/lib/db/pools";

const POOL_1 = "11111111-1111-4111-8111-111111111111";
const POOL_2 = "22222222-2222-4222-8222-222222222222";
const POOL_3 = "33333333-3333-4333-8333-333333333333";

function makePoolRow(id: string, createdAt: string, availableLiquidity: string) {
  return {
    id,
    name: `Pool ${id.slice(0, 4)}`,
    description: null,
    status: "active" as const,
    apr_bps: 1200,
    total_liquidity: "1000.000000",
    available_liquidity: availableLiquidity,
    total_borrowed: "0.000000",
    borrow_cap: null,
    created_at: new Date(createdAt.slice(0, 23) + "Z"),
    updated_at: new Date(createdAt.slice(0, 23) + "Z"),
    cursor_at: createdAt,
  };
}

interface RecordedQuery {
  limit?: number;
  offsetCalled: boolean;
  where?: unknown;
  orderBy?: unknown[];
}

function createRecordingDb(resultsQueue: unknown[][]) {
  const queries: RecordedQuery[] = [];
  const db = {
    select: () => {
      const record: RecordedQuery = { offsetCalled: false };
      queries.push(record);
      const chain: Record<string, unknown> = {
        from: () => chain,
        leftJoin: () => chain,
        where: (clause: unknown) => {
          record.where = clause;
          return chain;
        },
        orderBy: (...args: unknown[]) => {
          record.orderBy = args;
          return chain;
        },
        limit: (value: number) => {
          record.limit = value;
          return chain;
        },
        offset: () => {
          record.offsetCalled = true;
          return chain;
        },
        then: (resolve: (value: unknown[]) => unknown, reject?: (err: unknown) => unknown) =>
          Promise.resolve(resultsQueue.shift() ?? []).then(resolve, reject),
      };
      return chain;
    },
  };
  return { db: db as unknown as AnyDb, queries };
}

function makeRequest(query = "") {
  const url = new URL(`http://localhost/api/pools${query}`);
  return { nextUrl: url, url: url.toString(), headers: new Headers() } as unknown as NextRequest;
}

describe("fetchPools keyset pagination", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("queries limit + 1 rows without offset or count(*) and preserves microsecond cursor", async () => {
    const rows = [
      makePoolRow(POOL_1, "2026-12-20T01:00:02.123456Z", "500.000000"),
      makePoolRow(POOL_2, "2026-12-20T01:00:02.123100Z", "400.000000"),
      makePoolRow(POOL_3, "2026-12-20T01:00:01.000000Z", "300.000000"),
    ];
    const { db, queries } = createRecordingDb([rows]);

    const result = await fetchPools(db, { status: "active", limit: 2 });

    expect(queries).toHaveLength(1);
    expect(queries[0].limit).toBe(3);
    expect(queries[0].offsetCalled).toBe(false);
    expect(queries[0].orderBy).toHaveLength(2);
    expect(result.pools.map((p) => p.id)).toEqual([POOL_1, POOL_2]);
    expect(result.hasMore).toBe(true);
    expect(
      decodeKeysetCursor(result.nextCursor, {
        kind: "timestamp",
        by: "created_at",
        dir: "desc",
      }),
    ).toEqual({
      v: "2026-12-20T01:00:02.123100Z",
      id: POOL_2,
      by: "created_at",
      dir: "desc",
    });
  });

  it("supports available_liquidity numeric cursors and rejects mismatched cursors", async () => {
    const cursor = encodeKeysetCursor({
      v: "500.000000",
      id: POOL_1,
      by: "available_liquidity",
      dir: "desc",
    });
    const { db, queries } = createRecordingDb([
      [makePoolRow(POOL_2, "2026-12-20T01:00:01.000000Z", "400.000000")],
    ]);

    const result = await fetchPools(db, {
      limit: 2,
      cursor,
      orderBy: "available_liquidity",
      orderDirection: "desc",
    });

    expect(queries[0].limit).toBe(3);
    expect(queries[0].where).toBeDefined();
    expect(result.hasMore).toBe(false);
    expect(result.nextCursor).toBeNull();

    await expect(
      fetchPools(db, { limit: 2, cursor, orderBy: "created_at", orderDirection: "desc" }),
    ).rejects.toThrow(InvalidCursorError);
  });

  it("emits independent pool and pending loan cursors with precise timestamps", async () => {
    const timestamp = "2026-12-20T01:00:00.123456Z";
    const pools = [POOL_1, POOL_2].map((id) => makePoolRow(id, timestamp, "500.000000"));
    const loans = [POOL_2, POOL_3].map((id) => ({
      id, requested_at: new Date(timestamp), cursor_at: timestamp,
    }));
    const { db, queries } = createRecordingDb([pools, loans, [], []]);
    const first = await fetchAdminDashboardPools(db, { poolLimit: 1, loanLimit: 1 });
    expect(first.pools.map((r) => r.id)).toEqual([POOL_1]);
    expect(first.pendingLoans.map((r) => r.id)).toEqual([POOL_2]);
    expect(decodeKeysetCursor(first.nextPoolsCursor, { kind: "timestamp" }))
      .toEqual({ v: timestamp, id: POOL_1, by: "created_at", dir: "desc" });
    expect(decodeKeysetCursor(first.nextPendingCursor, { kind: "timestamp" }))
      .toEqual({ v: timestamp, id: POOL_2, by: "requested_at", dir: "asc" });

    const last = await fetchAdminDashboardPools(db, {
      poolsCursor: first.nextPoolsCursor!, pendingCursor: first.nextPendingCursor!,
    });
    expect(queries[2].where).toBeDefined();
    expect(last.nextPoolsCursor).toBeNull();
    expect(last.nextPendingCursor).toBeNull();
  });

  it("bounds fetchAdminDashboardPools queries with deterministic tie-breakers", async () => {
    const { db, queries } = createRecordingDb([[], []]);
    await fetchAdminDashboardPools(db);
    expect(queries).toHaveLength(2);
    expect(queries[0].limit).toBe(101);
    expect(queries[0].orderBy).toHaveLength(2);
    expect(queries[1].limit).toBe(101);
    expect(queries[1].orderBy).toHaveLength(2);
  });
});

describe("GET /api/pools", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns keyset pagination metadata", async () => {
    const { db } = createRecordingDb([
      [
        makePoolRow(POOL_1, "2026-12-20T01:00:02.000000Z", "500.000000"),
        makePoolRow(POOL_2, "2026-12-20T01:00:01.000000Z", "400.000000"),
      ],
    ]);
    mockGetDb.mockReturnValue(db);

    const response = await GET(makeRequest("?status=active&limit=1"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.pools).toHaveLength(1);
    expect(body.pagination).toEqual({
      limit: 1,
      hasMore: true,
      nextCursor: expect.any(String),
    });
  });

  it("rejects non-zero offset and invalid cursor/filter parameters with 400", async () => {
    const { db } = createRecordingDb([]);
    mockGetDb.mockReturnValue(db);

    expect((await GET(makeRequest("?offset=10"))).status).toBe(400);
    expect((await GET(makeRequest("?cursor=invalid"))).status).toBe(400);
    expect((await GET(makeRequest("?status=unknown"))).status).toBe(400);
    expect((await GET(makeRequest("?orderBy=apr_bps"))).status).toBe(400);
    expect((await GET(makeRequest("?orderDirection=sideways"))).status).toBe(400);
  });
});
