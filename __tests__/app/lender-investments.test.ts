import { drizzle } from "drizzle-orm/pg-proxy";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import LenderHomePage from "@/app/dashboard/lender/page";

const mockGetDb = vi.fn();
vi.mock("@/lib/db/client", () => ({ getDb: () => mockGetDb() }));
vi.mock("@/lib/auth/session", () => ({
  requireAuthenticatedUser: async () => ({ user: { id: "lender", walletAddress: "GLENDER" } }),
}));
vi.mock("@/lib/dashboard/metrics", () => ({
  getLenderDashboardMetrics: () => ({ totalEarnings: 0, deployedCapital: 0 }),
  presentLenderMetrics: () => [],
}));
vi.mock("@/components/dashboard/WorkspaceFrame", () => ({
  WorkspaceFrame: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/dashboard/WalletCard", () => ({ WalletCard: () => null }));
vi.mock("@/components/dashboard/LendingActions", () => ({ LendingActions: () => null }));
vi.mock("@/components/dashboard/LenderUtilizationChart", () => ({ LenderUtilizationChart: () => null }));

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
