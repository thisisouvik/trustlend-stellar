import { drizzle } from "drizzle-orm/pg-proxy";
import { afterEach, expect, it, vi } from "vitest";
import history from "@/app/dashboard/lender/history/page";
import marketplace from "@/app/dashboard/lender/marketplace/page";
import pools from "@/app/dashboard/lender/pools/page";
import portfolio from "@/app/dashboard/lender/portfolio/page";
import profile from "@/app/dashboard/lender/profile/page";
import risk from "@/app/dashboard/lender/risk/page";
import { WorkspaceFrame } from "@/components/dashboard/WorkspaceFrame";
import { LenderUnavailable } from "@/components/dashboard/LenderUnavailable";

const getDb = vi.hoisted(() => vi.fn());
vi.mock("@/lib/stellar/wallet", () => ({}));
vi.mock("@/lib/db/client", () => ({ getDb }));
vi.mock("@/lib/auth/session", () => ({
  requireAuthenticatedUser: async (role: string) => {
    expect(role).toBe("lender");
    return { user: { id: "lender", role, fullName: "Test Lender", walletAddress: "" } };
  },
}));
vi.mock("@/components/dashboard/WorkspaceFrame", () => ({ WorkspaceFrame: () => null }));

afterEach(() => vi.restoreAllMocks());

const pages = [
  ["marketplace", () => marketplace({})],
  ["history", history],
  ["portfolio", portfolio],
  ["risk", risk],
  ["pools", pools],
  ["profile", profile],
] as const;

it.each(pages)("renders %s without loading a full profile", async (name, render) => {
  const profileQueries: string[] = [];
  getDb.mockReturnValue(drizzle(async query => {
    if (query.includes('from "profiles"')) profileQueries.push(query);
    return { rows: [] };
  }));
  const page = await render();
  expect(page.type).toBe(WorkspaceFrame);
  expect(page.props.userName).toBe("Test Lender");
  expect(page.props.currentPath).toBe("/dashboard/lender/" + name);
  expect(profileQueries).toHaveLength(["profile", "pools"].includes(name) ? 1 : 0);
  for (const query of profileQueries) {
    expect(query).toContain('"kyc_status"');
    expect(query).not.toMatch(/regulated_pool_access|updated_at|referral_code/);
  }
});

it.each(pages)("preserves navigation and retry on a %s data outage", async (name, render) => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  getDb.mockReturnValue(drizzle(async () => { throw new Error("private query details"); }));
  const page = await render();
  expect(page.type).toBe(LenderUnavailable);
  expect(page.props.path).toBe("/dashboard/lender/" + name);
  expect(page.props.metrics).toEqual([]);
  expect(JSON.stringify(log.mock.calls)).not.toContain("private query details");
});
