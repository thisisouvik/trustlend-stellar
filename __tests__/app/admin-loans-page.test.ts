import { renderToStaticMarkup } from "react-dom/server";
import { encodeKeysetCursor } from "@/lib/db/pagination";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ledgerTransactions, loanRepayments, loans } from "@/lib/db/schema";

const mockGetDb = vi.fn();

vi.mock("@/lib/db/client", () => ({
  getDb: () => mockGetDb(),
}));
vi.mock("@/lib/auth/session", () => ({
  requireTradeVaultAdmin: vi.fn().mockResolvedValue({
    user: { id: "admin-1", email: "admin@trustlend.test", fullName: "Admin", walletAddress: "GADMIN" },
  }),
}));
vi.mock("@/lib/dashboard/metrics", () => ({
  getAdminDashboardMetrics: vi.fn().mockResolvedValue({}),
  presentAdminMetrics: vi.fn().mockReturnValue([]),
}));
vi.mock("@/components/dashboard/WorkspaceFrame", () => ({
  WorkspaceFrame: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/dashboard/WalletCard", () => ({
  WalletCard: () => null,
}));

import AdminLoansPage from "@/app/dashboard/admin/loans/page";

interface RecordedQuery {
  table?: unknown;
  where?: unknown;
  orderBy?: unknown[];
  limit?: number;
}

function createRecordingDb(resultsByTable: Map<unknown, unknown[]>) {
  const queries: RecordedQuery[] = [];
  const select = () => {
    const record: RecordedQuery = {};
    queries.push(record);
    const chain: Record<string, unknown> = {
      from: (table: unknown) => {
        record.table = table;
        return chain;
      },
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
        Promise.resolve(resultsByTable.get(record.table) ?? []).then(resolve, reject),
    };
    return chain;
  };
  const db = { select, selectDistinctOn: select };
  return { db, queries };
}

describe("AdminLoansPage query bounds", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("skips querying ledger_transactions when there are no repayments on the page", async () => {
    const { db, queries } = createRecordingDb(new Map());
    mockGetDb.mockReturnValue(db);

    await AdminLoansPage({});

    expect(queries).toHaveLength(2);
    expect(queries.map((q) => q.table)).toEqual([loans, loanRepayments]);
    expect(queries[0].limit).toBe(41);
    expect(queries[0].orderBy).toHaveLength(2);
    expect(queries[1].limit).toBe(41);
    expect(queries[1].orderBy).toHaveLength(2);
  });

  it("preserves the other list cursor and skips ledger lookups for verified repayments", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const paidAt = new Date("2026-12-20T01:00:00.000Z");
    const payment = { id, loanId: id, payerId: id, paidAt, createdAt: paidAt, amount: "10", txRef: "a".repeat(64) };
    const { db, queries } = createRecordingDb(new Map([[loanRepayments, [payment]]]));
    mockGetDb.mockReturnValue(db);
    const loansCursor = encodeKeysetCursor({ id, v: paidAt.toISOString(), by: "requested_at", dir: "desc" });
    const repaymentsCursor = encodeKeysetCursor({ id, v: paidAt.toISOString(), by: "paid_at", dir: "desc" });
    const html = renderToStaticMarkup(await AdminLoansPage({
      searchParams: Promise.resolve({ loansCursor, repaymentsCursor }),
    }));
    expect(queries).toHaveLength(2);
    expect(html).toContain(`href="/dashboard/admin/loans?repaymentsCursor=${repaymentsCursor}"`);
    expect(html).toContain(`href="/dashboard/admin/loans?loansCursor=${loansCursor}"`);
    expect(html).toContain(payment.txRef);
  });

  it("bounds ledger_transactions lookup to the current page repayment IDs", async () => {
    const repaymentRows = [
      {
        id: "11111111-1111-4111-8111-111111111111",
        loanId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        payerId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        amount: "50.000000",
        paidAt: new Date("2026-12-20T01:00:00.000Z"),
        txRef: null,
        metadata: {},
        createdAt: new Date("2026-12-20T01:00:00.000Z"),
        cursor_at: "2026-12-20T01:00:00.000000Z",
      },
      {
        id: "22222222-2222-4222-8222-222222222222",
        loanId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        payerId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        amount: "25.000000",
        paidAt: new Date("2026-12-19T01:00:00.000Z"),
        txRef: null,
        metadata: {},
        createdAt: new Date("2026-12-19T01:00:00.000Z"),
        cursor_at: "2026-12-19T01:00:00.000000Z",
      },
    ];
    const { db, queries } = createRecordingDb(
      new Map<unknown, unknown[]>([[loanRepayments, repaymentRows]]),
    );
    mockGetDb.mockReturnValue(db);

    await AdminLoansPage({});

    const ledgerQuery = queries.find((q) => q.table === ledgerTransactions);
    expect(ledgerQuery).toBeDefined();
    expect(ledgerQuery?.where).toBeDefined();
    expect(ledgerQuery?.limit).toBe(2);
    expect(ledgerQuery?.orderBy).toHaveLength(3);
  });
});
