import { sql, type SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pg-proxy";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { decodeKeysetCursor, encodeKeysetCursor } from "@/lib/db/pagination";
import { getLedgerByRef, getMarketplaceLoans, getMarketplaceLoansPage } from "@/lib/db/queries";

const LOAN_1 = "11111111-1111-4111-8111-111111111111";
const LOAN_2 = "22222222-2222-4222-8222-222222222222";
const BORROWER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

interface RecordedQuery {
  limit?: number;
  where?: SQL;
  orderBy?: SQL[];
}

function createRecordingDb(rows: unknown[]) {
  const queries: RecordedQuery[] = [];
  function select() {
    const record: RecordedQuery = {};
    queries.push(record);
    const chain: Record<string, unknown> = {
      from: () => chain,
      leftJoin: () => chain,
      where: (clause: SQL) => {
        record.where = clause;
        return chain;
      },
      orderBy: (...args: SQL[]) => {
        record.orderBy = args;
        return chain;
      },
      limit: (value: number) => {
        record.limit = value;
        return chain;
      },
      then: (resolve: (value: unknown[]) => unknown, reject?: (err: unknown) => unknown) =>
        Promise.resolve(rows).then(resolve, reject),
    };
    return chain;
  }
  const db = { select };
  return { db: db as unknown as Db, queries };
}

function makeMarketplaceRow(id: string, createdAt: string) {
  return {
    id,
    principal_amount: "100.000000",
    funded_amount: "20.000000",
    apr_bps: 1200,
    duration_days: 30,
    borrower_id: BORROWER,
    borrower_name: "Alice",
    borrower_wallet: "GABC",
    trust_score: 600,
    created_at: new Date(createdAt.slice(0, 23) + "Z"),
    cursor_at: createdAt,
    lender_count: 1,
    onchain_loan_id: 7,
  };
}

describe("queries bounding and keyset pagination", () => {
  it("returns one latest ledger row per visible reference regardless of contribution count", async () => {
    const queries: { query: string; params: unknown[] }[] = [];
    const db = drizzle(async (query, params) => {
      queries.push({ query, params });
      return { rows: [] };
    }) as unknown as Db;
    await getLedgerByRef(db, "loan_fund", []);
    await getLedgerByRef(db, "loan_fund", [LOAN_1, LOAN_1, LOAN_2]);

    expect(queries).toHaveLength(1);
    expect(queries[0].query).toContain("inner join lateral");
    expect(queries[0].query).toContain('"ref_id" = refs.ref_id');
    expect(queries[0].query).toContain('order by "ledger_transactions"."created_at" desc, "ledger_transactions"."id" desc');
    expect(queries[0].params).toEqual([[LOAN_1, LOAN_2], 1, 2]);
  });

  it("paginates getMarketplaceLoansPage with limit + 1 and (created_at, id) cursor", async () => {
    const rows = [
      makeMarketplaceRow(LOAN_1, "2026-12-20T00:00:01.000111Z"),
      makeMarketplaceRow(LOAN_2, "2026-12-20T00:00:01.000222Z"),
    ];
    const { db, queries } = createRecordingDb(rows);

    const page = await getMarketplaceLoansPage(db, { limit: 1 });

    expect(queries[0].limit).toBe(2);
    expect(queries[0].orderBy).toHaveLength(2);
    expect(page.hasMore).toBe(true);
    expect(page.loans).toHaveLength(1);
    expect(page.loans[0]).toMatchObject({
      id: LOAN_1,
      principal_amount: 100,
      funded_amount: 20,
      lender_count: 1,
      onchain_loan_id: 7,
    });
    expect(
      decodeKeysetCursor(page.nextCursor, {
        kind: "timestamp",
        by: "created_at",
        dir: "asc",
      }),
    ).toEqual({
      v: "2026-12-20T00:00:01.000111Z",
      id: LOAN_1,
      by: "created_at",
      dir: "asc",
    });
  });

  it.each([
    ["apr_desc", "apr_bps", "desc", "<", "1200"],
    ["apr_asc", "apr_bps", "asc", ">", "1200"],
    ["term_desc", "duration_days", "desc", "<", "30"],
    ["term_asc", "duration_days", "asc", ">", "30"],
  ] as const)("applies filters and the %s cursor in the database", async (sort, by, dir, op, value) => {
    const rows = [LOAN_1, LOAN_2].map((id) => ({
      ...makeMarketplaceRow(id, "2026-12-20T00:00:01.000111Z"),
      cursor_at: value,
    }));
    const { db, queries } = createRecordingDb(rows);
    const filters = { sort, maxDurationDays: 90, highReputationOnly: true, limit: 1 };
    const page = await getMarketplaceLoansPage(db, filters);
    expect(decodeKeysetCursor(page.nextCursor, { kind: "integer", by, dir }))
      .toEqual({ v: value, id: LOAN_1, by, dir });

    await getMarketplaceLoansPage(db, { ...filters, cursor: page.nextCursor! });
    const dialect = new PgDialect();
    const where = dialect.sqlToQuery(queries[1].where!);
    expect(where.sql).toContain('"loans"."duration_days" <=');
    expect(where.sql).toContain('"reputation_snapshots"."score_total" >=');
    expect(where.sql).toContain(`("loans"."${by}", "loans"."id") ${op}`);
    expect(where.params).toEqual([90, 500, value, LOAN_1]);
    const order = dialect.sqlToQuery(sql.join(queries[1].orderBy!, sql`, `));
    expect(order.sql).toBe(`"loans"."${by}" ${dir}, "loans"."id" ${dir}`);
    expect(queries[1].limit).toBe(2);
  });

  it("accepts a cursor in getMarketplaceLoansPage and keeps getMarketplaceLoans bounded", async () => {
    const cursor = encodeKeysetCursor({
      v: "2026-12-20T00:00:01.000111Z",
      id: LOAN_1,
      by: "created_at",
      dir: "asc",
    });
    const { db, queries } = createRecordingDb([]);

    await getMarketplaceLoansPage(db, { limit: 10, cursor });
    await getMarketplaceLoans(db);

    expect(queries[0].where).toBeDefined();
    expect(queries[0].limit).toBe(11);
    expect(queries[1].limit).toBe(21);
  });
});
