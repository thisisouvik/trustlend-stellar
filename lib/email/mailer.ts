import nodemailer from "nodemailer";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import {
  loanApprovedTemplate,
  loanFundedTemplate,
  paymentOverdueTemplate,
} from "@/lib/email/templates";

interface EmailPayload {
  to: string;
  subject: string;
  html: string;
  text: string;
}

interface LoanEmailInput {
  userId: string;
  amount: number;
  loanId: string;
}

interface OverdueEmailInput extends LoanEmailInput {
  dueAt: string;
}

export function isResendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL);
}

function provider() {
  return process.env.EMAIL_PROVIDER || (process.env.MAILPIT_URL ? "mailpit" : "resend");
}

const recipient = z.email().max(254);

function validRelay(value: string | undefined) {
  if (!value || /[\r\n]/.test(value)) return false;
  try {
    const url = new URL(value);
    return Boolean(url.hostname) && ["smtp:", "smtps:"].includes(url.protocol);
  } catch {
    return false;
  }
}

function smtpSender() {
  return process.env.SMTP_FROM_EMAIL || process.env.RESEND_FROM_EMAIL;
}

export function isEmailConfigured(): boolean {
  switch (provider()) {
    case "smtp":
      return Boolean(smtpSender() && validRelay(process.env.SMTP_URL));
    case "mailpit":
      return Boolean(process.env.MAILPIT_URL);
    case "resend":
      return isResendConfigured();
    default:
      return false;
  }
}

function appUrl(path: string) {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  return new URL(path, base).toString();
}

async function getUserEmail(userId: string): Promise<string | null> {
  const db = getDb();
  if (!db) return null;

  try {
    const [row] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
    return row?.email ?? null;
  } catch {
    console.warn("[email] Could not resolve notification recipient");
    return null;
  }
}

async function sendEmail(payload: EmailPayload): Promise<void> {
  if (!isEmailConfigured()) return;
  if (provider() === "smtp") {
    const transport = nodemailer.createTransport(process.env.SMTP_URL!);
    try {
      await transport.sendMail({
        ...payload,
        from: smtpSender(),
        replyTo: process.env.SMTP_REPLY_TO_EMAIL || undefined,
        disableFileAccess: true,
        disableUrlAccess: true,
      });
    } finally {
      transport.close();
    }
    return;
  }

  if (provider() === "mailpit") {
    const mailpit = process.env.MAILPIT_URL!;
    const result = await fetch(new URL("/api/v1/send", mailpit), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        From: { Email: process.env.MAILPIT_FROM_EMAIL || "notifications@trustlend.test", Name: "TrustLend" },
        To: [{ Email: payload.to }],
        Subject: payload.subject,
        HTML: payload.html,
        Text: payload.text,
      }),
      redirect: "error",
      signal: AbortSignal.timeout(5_000),
    });
    await result.body?.cancel();
    if (!result.ok) throw new Error(`Mailpit API returned ${result.status}`);
    return;
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
    headers: {
      authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.RESEND_FROM_EMAIL,
      reply_to: process.env.RESEND_REPLY_TO_EMAIL || undefined,
      to: payload.to,
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
    }),
  });

  await res.body?.cancel();
  if (!res.ok) throw new Error(`Resend API returned ${res.status}`);
}

async function sendLoanEmail(
  userId: string,
  template: ReturnType<typeof loanApprovedTemplate>,
): Promise<void> {
  try {
    const to = await getUserEmail(userId);
    // A loan notification must only go to one bare mailbox.
    if (!to || to.length > 254 || !recipient.safeParse(to).success) return;
    await sendEmail({ to, ...template });
  } catch {
    // Relay errors can include credentials, addresses and message content.
    console.error("[email] Loan notification delivery failed", { provider: provider() });
  }
}

export async function sendLoanApprovedEmail({
  userId,
  amount,
  loanId,
}: LoanEmailInput): Promise<void> {
  await sendLoanEmail(
    userId,
    loanApprovedTemplate({
      amount,
      dashboardUrl: appUrl(`/dashboard/borrower/loans?loan=${encodeURIComponent(loanId)}`),
    }),
  );
}

export async function sendLoanFundedEmail({
  userId,
  amount,
  loanId,
}: LoanEmailInput): Promise<void> {
  await sendLoanEmail(
    userId,
    loanFundedTemplate({
      amount,
      dashboardUrl: appUrl(`/dashboard/borrower/loans?loan=${encodeURIComponent(loanId)}`),
    }),
  );
}

export async function sendPaymentOverdueEmail({
  userId,
  amount,
  loanId,
  dueAt,
}: OverdueEmailInput): Promise<void> {
  await sendLoanEmail(
    userId,
    paymentOverdueTemplate({
      amount,
      dueAt,
      dashboardUrl: appUrl(`/dashboard/borrower/repay?loan=${encodeURIComponent(loanId)}`),
    }),
  );
}
