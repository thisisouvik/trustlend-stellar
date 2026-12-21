import type { LookupAddress } from "node:dns";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/admin/webhooks/route";
import { PATCH } from "@/app/api/admin/webhooks/[id]/route";

const { insert, update } = vi.hoisted(() => ({ insert: vi.fn(), update: vi.fn() }));
const lookup = vi.hoisted(() => vi.fn<() => Promise<LookupAddress[]>>());
vi.mock("node:dns/promises", () => ({ lookup }));
vi.mock("drizzle-orm", () => ({ desc: vi.fn(), eq: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ enforceRouteRateLimit: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/auth/session", () => ({
  requireApiAdmin: vi.fn().mockResolvedValue({ id: "admin" }),
  UnauthorizedError: class extends Error {},
}));
vi.mock("@/lib/db/client", () => ({ getDb: () => ({ insert, update }) }));
vi.mock("@/lib/db/schema", () => ({ webhookEndpoints: {} }));

describe("admin webhook URL validation", () => {
  beforeEach(() => vi.clearAllMocks());

  it("rejects a private address before creating a webhook", async () => {
    const response = await POST(new NextRequest("https://example.com/api/admin/webhooks", {
      method: "POST",
      body: JSON.stringify({
        name: "Loan alert",
        url: "https://127.0.0.1/hook",
        platform: "custom",
        topic: "all",
      }),
    }));
    expect(response?.status).toBe(400);
    expect(insert).not.toHaveBeenCalled();
  });

  it("rejects a hostname resolving to metadata before updating a webhook", async () => {
    vi.mocked(lookup).mockResolvedValueOnce([{ address: "169.254.169.254", family: 4 }]);
    const response = await PATCH(new NextRequest("https://example.com/api/admin/webhooks/1", {
      method: "PATCH",
      body: JSON.stringify({ url: "https://example.com/hook" }),
    }), { params: Promise.resolve({ id: "1" }) });
    expect(response?.status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });
});
