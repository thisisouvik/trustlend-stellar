import { describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { decodeKeysetCursor, encodeKeysetCursor } from "@/lib/db/pagination";
import { getLedgerByRef, getMarketplaceLoans, getMarketplaceLoansPage } from "@/lib/db/queries";

const LOAN_1 = "11111111-1111-4111-8111-111111111111";
const LOAN_2 = "22222222-2222-4222-8222-222222222222";
const BORROWER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

interface RecordedQuery {
  limit?: number;
  where?: unknown;
  orderBy?: unknown[];
}

function createRecordingDb(rows: unknown[]) {
  const queries: RecordedQuery[] = [];
  const db = {
    select: () => {
      const record: RecordedQuery = {};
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
        then: (resolve: (value: unknown[]) => unknown, reject?: (err: unknown) => unknown) =>
          Promise.resolve(rows).then(resolve, reject),
      };
      return chain;
    },
  };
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
  it("bounds getLedgerByRef with a default and clamped max limit", async () => {
    const { db, queries } = createRecordingDb([]);

    await getLedgerByRef(db, "loan_fund", [LOAN_1]);
    await getLedgerByRef(db, "loan_fund", [LOAN_1], 9999);

    expect(queries[0].limit).toBe(200);
    expect(queries[0].orderBy).toHaveLength(2);
    expect(queries[1].limit).toBe(500);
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
