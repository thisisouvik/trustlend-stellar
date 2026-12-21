import { drizzle } from "drizzle-orm/pg-proxy";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import LenderHomePage from "@/app/dashboard/lender/page";
import { getLenderDashboardMetrics } from "@/lib/dashboard/metrics";

const mockGetDb = vi.fn();
vi.mock("@/lib/db/client", () => ({ getDb: () => mockGetDb() }));
vi.mock("@/lib/auth/session", () => ({
  requireAuthenticatedUser: async () => ({ user: { id: "lender", walletAddress: "GLENDER" } }),
}));
vi.mock("@/lib/dashboard/metrics", () => ({
  getLenderDashboardMetrics: vi.fn(async () => ({ totalEarnings: 0, deployedCapital: 0 })),
  presentLenderMetrics: () => [],
}));
vi.mock("@/components/dashboard/WorkspaceFrame", () => ({
  WorkspaceFrame: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/dashboard/WalletCard", () => ({ WalletCard: () => null }));
vi.mock("@/components/dashboard/LenderUtilizationChart", () => ({ LenderUtilizationChart: () => null }));

afterEach(() => vi.restoreAllMocks());

it("does not report zero balances when investment totals are unavailable", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(getLenderDashboardMetrics).mockRejectedValueOnce(new Error("timeout"));
  mockGetDb.mockReturnValue(drizzle(async () => ({ rows: [] })));
  const html = renderToStaticMarkup(await LenderHomePage());
  expect(html).toContain("Temporarily unavailable: investment totals");
  expect(html).toContain("Unavailable");
  expect(html).not.toContain("0.00 XLM");
  expect(html).toContain("Loan Marketplace");
});

it.each([
  ["profiles", "verification status"],
  ["pool_positions", "pool deposits"],
  ["loans", "open loan count"],
  ["ledger_transactions", "direct loans"],
  ["loan_repayments", "repayment links"],
])("keeps the lender overview usable when %s fails", async (table, label) => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const fundingHash = "b".repeat(64);
  mockGetDb.mockReturnValue(drizzle(async (query) => {
    if (query.includes(`from "${table}"`)) throw new Error("private account details");
    if (query.includes('from "profiles"')) return { rows: [["verified"]] };
    if (query.includes('from "pool_positions"')) {
      return { rows: [["p1", "pool-A", "active", "100", "5"]] };
    }
    if (query.includes('from "ledger_transactions"')) {
      return { rows: [["tx1", "loan1", "100", { txHash: fundingHash }, "repaid", "105"]] };
    }
    return { rows: [] };
  }));

  const html = renderToStaticMarkup(await LenderHomePage());
  expect(html).toContain("Temporarily unavailable: " + label);
  expect(html).toContain("Investment summary");
  expect(html).not.toContain("KYC not verified");
  expect(html).not.toContain("private account details");
  expect(JSON.stringify(log.mock.calls)).not.toContain("private account details");
  if (table !== "pool_positions") expect(html).toContain("pool-A");
  if (table !== "ledger_transactions") expect(html).toContain(fundingHash);
  if (table === "loan_repayments") {
    expect(html).toContain("Verify Funding");
    expect(html).not.toContain("Verify Repayment");
  }
});

it("looks up repayment hashes only for repaid loans in the lender's latest 20 investments", async () => {
  const queries: { query: string; params: unknown[] }[] = [];
  const repaymentHash = "a".repeat(64);
  const fundingHash = "b".repeat(64);
  const db = drizzle(async (query, params) => {
    queries.push({ query, params });
    if (query.includes('from "ledger_transactions"')) {
      return { rows: [
        ["tx1", "loan1", "100", {}, "repaid", "105"],
        ["tx2", "loan2", "50", { txHash: fundingHash }, "active", "0"],
      ] };
    }
    if (query.includes('from "loan_repayments"')) {
      return { rows: [["loan1", null, { txHash: repaymentHash }]] };
    }
    return { rows: [] };
  });
  mockGetDb.mockReturnValue(db);

  const html = renderToStaticMarkup(await LenderHomePage());
  const funding = queries.find((q) => q.query.includes('from "ledger_transactions"'));
  expect(funding?.query).toContain('left join "loans"');
  expect(funding?.params).toEqual(["lender", "loan_fund", 20]);
  const payments = queries.find((q) => q.query.includes('from "loan_repayments"'));
  expect(payments?.query).toContain('"ledger_transactions"."ref_id" = "loan_repayments"."id"');
  expect(payments?.params).toEqual(["loan_repay", "loan1", 1]);
  expect(html).toContain(repaymentHash);
  expect(html).toContain(fundingHash);
});
