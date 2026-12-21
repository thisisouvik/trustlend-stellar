import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

import { createFakeDb } from "../helpers/fake-db";

// ── Mock the database: getUserEmail() runs one select on users ───────────────
const smtp = vi.hoisted(() => ({ sendMail: vi.fn(), close: vi.fn() }));
vi.mock("nodemailer", () => ({ default: { createTransport: vi.fn(() => smtp) } }));

const fakeDb = createFakeDb();

vi.mock("@/lib/db/client", () => ({
  getDb: () => fakeDb,
}));

/** Queue the users row the next e-mail lookup will read. */
function primeUserEmail(email: string | null) {
  fakeDb.reset();
  fakeDb.queue(email === null ? [] : [{ email }]);
}

import {
  isEmailConfigured,
  isResendConfigured,
  sendLoanApprovedEmail,
  sendLoanFundedEmail,
  sendPaymentOverdueEmail,
} from "@/lib/email/resend";
import {
  loanApprovedTemplate,
  loanFundedTemplate,
  paymentOverdueTemplate,
} from "@/lib/email/templates";

it("captures loan notifications with Mailpit when self-hosted", async () => {
  vi.stubEnv("MAILPIT_URL", "http://mailpit:8025");
  vi.stubEnv("MAILPIT_FROM_EMAIL", "notify@example.test");
  primeUserEmail("borrower@example.test");
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response());
  vi.stubGlobal("fetch", fetchMock);

  try {
    expect(isEmailConfigured()).toBe(true);
    await sendLoanApprovedEmail({ userId: "user-123", amount: 500, loanId: "loan-456" });
    const [url, options] = fetchMock.mock.calls[0];
    expect(url.toString()).toBe("http://mailpit:8025/api/v1/send");
    expect(JSON.parse(String(options?.body))).toMatchObject({
      From: { Email: "notify@example.test" },
      To: [{ Email: "borrower@example.test" }],
      Subject: "Loan Approved",
    });
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});

describe("SMTP delivery", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("EMAIL_PROVIDER", "smtp");
    vi.stubEnv("SMTP_URL", "smtp://mailpit:1025");
    vi.stubEnv("SMTP_FROM_EMAIL", "notify@example.test");
    vi.stubGlobal("fetch", vi.fn());
    primeUserEmail("borrower@example.test");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("sends both template variants through the configured relay", async () => {
    const { default: nodemailer } = await import("nodemailer");
    await sendPaymentOverdueEmail({
      userId: "user", amount: 200, loanId: "loan", dueAt: "2026-08-01T00:00:00Z",
    });
    expect(nodemailer.createTransport).toHaveBeenCalledWith("smtp://mailpit:1025");
    expect(smtp.sendMail).toHaveBeenCalledWith(expect.objectContaining({
      from: "notify@example.test", to: "borrower@example.test",
      subject: "Payment Overdue", html: expect.stringContaining("Repay Now"),
      text: expect.stringContaining("200 XLM"),
    }));
    expect(smtp.close).toHaveBeenCalledOnce();
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each(["smtp://", "smtp:///missing-host", "https://relay.test", "smtp://relay.test:99999"])(
    "rejects invalid SMTP configuration %s",
    (url) => {
      vi.stubEnv("SMTP_URL", url);
      expect(isEmailConfigured()).toBe(false);
    },
  );

  it.each(["a@example.test,b@example.test", "a@example.test\r\n", "x".repeat(255) + "@example.test"])(
    "skips invalid or multiple recipients",
    async (address) => {
      primeUserEmail(address);
      await sendLoanApprovedEmail({ userId: "user", amount: 10, loanId: "loan" });
      expect(smtp.sendMail).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it("closes failed transports and keeps private relay details out of logs", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      smtp.sendMail.mockRejectedValueOnce(new Error("private relay details"));
      await sendLoanApprovedEmail({ userId: "user", amount: 10, loanId: "loan" });
      expect(smtp.close).toHaveBeenCalledOnce();
      expect(log).toHaveBeenCalledOnce();
      expect(JSON.stringify(log.mock.calls)).not.toContain("private relay details");
    } finally {
      log.mockRestore();
    }
  });

  it("never falls through to Resend if SMTP is incomplete", async () => {
    vi.stubEnv("SMTP_URL", "");
    vi.stubEnv("RESEND_API_KEY", "test");
    vi.stubEnv("RESEND_FROM_EMAIL", "notify@example.test");
    expect(isEmailConfigured()).toBe(false);
    await sendLoanApprovedEmail({ userId: "user", amount: 100, loanId: "loan" });
    expect(smtp.sendMail).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("Email Templates", () => {
  describe("loanApprovedTemplate", () => {
    it("generates correct subject, html and text with loan details link", () => {
      const template = loanApprovedTemplate({
        amount: 500,
        dashboardUrl: "http://localhost:3000/dashboard/borrower/loans?loan=loan-123",
      });

      expect(template.subject).toBe("Loan Approved");
      expect(template.text).toContain("500 XLM");
      expect(template.text).toContain("http://localhost:3000/dashboard/borrower/loans?loan=loan-123");
      expect(template.html).toContain("Loan Approved");
      expect(template.html).toContain("500 XLM");
      expect(template.html).toContain("View Loan Details");
      expect(template.html).toContain("http://localhost:3000/dashboard/borrower/loans?loan=loan-123");
    });
  });

  describe("loanFundedTemplate", () => {
    it("generates correct subject, html and text with loan details link upon funding", () => {
      const template = loanFundedTemplate({
        amount: 1500,
        dashboardUrl: "http://localhost:3000/dashboard/borrower/loans?loan=loan-456",
      });

      expect(template.subject).toBe("Loan Funded");
      expect(template.text).toContain("1,500 XLM");
      expect(template.text).toContain("http://localhost:3000/dashboard/borrower/loans?loan=loan-456");
      expect(template.html).toContain("Loan Funded");
      expect(template.html).toContain("1,500 XLM");
      expect(template.html).toContain("View Loan Details");
      expect(template.html).toContain("http://localhost:3000/dashboard/borrower/loans?loan=loan-456");
    });
  });

  describe("paymentOverdueTemplate", () => {
    it("generates overdue notification email template", () => {
      const template = paymentOverdueTemplate({
        amount: 250,
        dueAt: "2026-08-01T00:00:00Z",
        dashboardUrl: "http://localhost:3000/dashboard/borrower/repay?loan=loan-789",
      });

      expect(template.subject).toBe("Payment Overdue");
      expect(template.text).toContain("250 XLM");
      expect(template.html).toContain("Repay Now");
    });
  });
});

describe("Resend Email Delivery", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = {
      ...originalEnv,
      EMAIL_PROVIDER: "resend",
      RESEND_API_KEY: "re_mock_api_key_123",
      RESEND_FROM_EMAIL: "TrustLend <notifications@trustlend.finance>",
      NEXT_PUBLIC_SITE_URL: "https://trustlend.finance",
    };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("isResendConfigured returns true when credentials exist", () => {
    expect(isResendConfigured()).toBe(true);
  });

  it("isResendConfigured returns false when env variables are missing", () => {
    delete process.env.RESEND_API_KEY;
    expect(isResendConfigured()).toBe(false);
  });

  it("sends loan funded email immediately to the borrower", async () => {
    primeUserEmail("borrower@example.com");

    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);

    await sendLoanFundedEmail({
      userId: "user-123",
      amount: 1000,
      loanId: "loan-abc",
    });

    expect(fakeDb.calls.some((c) => c.method === "select")).toBe(true);
    expect(fetchMock).toHaveBeenCalledOnce();

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(options.method).toBe("POST");
    expect(options.headers["authorization"]).toBe("Bearer re_mock_api_key_123");

    const body = JSON.parse(options.body);
    expect(body.to).toBe("borrower@example.com");
    expect(body.subject).toBe("Loan Funded");
    expect(body.html).toContain("https://trustlend.finance/dashboard/borrower/loans?loan=loan-abc");
    expect(body.html).toContain("View Loan Details");
  });

  it("sends loan approved email to borrower", async () => {
    primeUserEmail("borrower@example.com");

    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);

    await sendLoanApprovedEmail({
      userId: "user-123",
      amount: 500,
      loanId: "loan-def",
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.to).toBe("borrower@example.com");
    expect(body.subject).toBe("Loan Approved");
    expect(body.html).toContain("https://trustlend.finance/dashboard/borrower/loans?loan=loan-def");
  });

  it("handles missing user email gracefully without throwing", async () => {
    primeUserEmail(null);

    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      sendLoanFundedEmail({
        userId: "non-existent-user",
        amount: 1000,
        loanId: "loan-xyz",
      })
    ).resolves.not.toThrow();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("catches and logs API failures without unhandled rejections", async () => {
    primeUserEmail("borrower@example.com");

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        text: () => Promise.resolve("Internal Resend error"),
      })
    );

    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      sendLoanFundedEmail({
        userId: "user-123",
        amount: 1000,
        loanId: "loan-xyz",
      })
    ).resolves.not.toThrow();

    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });
});
