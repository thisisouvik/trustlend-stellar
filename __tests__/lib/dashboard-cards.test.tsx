import { presentBorrowerMetrics, presentLenderMetrics } from "@/lib/dashboard/metrics";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { AdminOverview } from "@/components/dashboard/admin/AdminOverview";
import { VerificationCard } from "@/components/dashboard/borrower/VerificationCard";
import { LendingActions } from "@/components/dashboard/lender/LendingActions";
import { StatCard } from "@/components/ui/stat-card";

describe("dashboard summaries", () => {
  it("formats dashboard amounts already denominated in XLM exactly once", () => {
    const borrower = presentBorrowerMetrics({
      reputationScore: 250, availableCredit: 2500, activeLoans: 0, pendingLoans: 0, repaymentRate: 100,
    });
    const lender = presentLenderMetrics({
      deployedCapital: 1234.5, totalEarnings: 12.25, activePositions: 2, defaultRate: 0,
    });
    expect(borrower[1].value).toBe("2,500.00 XLM");
    expect(lender[0].value).toBe("1,234.50 XLM");
    expect(lender[1].value).toBe("12.25 XLM");
  });

  it("renders the exact supplied balance on the first paint", () => {
    const html = renderToStaticMarkup(<StatCard label="Capital deployed" value="1,234.50 XLM" />);
    expect(html).toContain(">1,234.50 XLM<");
  });

  it("keeps borrower verification progress and the next step together", () => {
    const html = renderToStaticMarkup(
      <VerificationCard
        verificationProgress={50}
        verificationItems={[{ label: "Wallet", done: true }, { label: "Phone", done: false }]}
      />,
    );
    expect(html).toContain('aria-valuenow="50"');
    expect(html).toContain("Wallet");
    expect(html).toContain("Phone");
    expect(html).toContain('href="/dashboard/borrower/profile"');
  });

  it("keeps both funding destinations and distinguishes recent and active positions", () => {
    const html = renderToStaticMarkup(
      <LendingActions openLoans={6} positions={5} activePositions={12}
        deployed="700.00 XLM" earnings="-1.25 XLM" positive={false} />,
    );
    expect(html).toContain('href="/dashboard/lender/marketplace"');
    expect(html).toContain('href="/dashboard/lender/pools"');
    for (const value of ["6 open", "5 positions", "12 active positions", "700.00 XLM", "-1.25 XLM"]) {
      expect(html).toContain(value);
    }
  });

  it("handles empty admin activity without drawing invalid percentages", () => {
    const html = renderToStaticMarkup(
      <AdminOverview totalUsers={0} activeUsers={0} borrowersCount={0} lendersCount={0}
        loanCount={0} sanctionedAmount={0} repaidAmount={0}
        txToday={0} txWeekly={0} txMonthly={0} txAllTime={0} />,
    );
    expect(html).not.toMatch(/NaN|Infinity/);
    for (const label of ["Borrowers", "Lenders", "Amount repaid", "Today", "Weekly", "Monthly", "All-time"]) {
      expect(html).toContain(label);
    }
  });
});
