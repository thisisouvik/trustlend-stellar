import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { documentUrl } from "@/lib/storage/access";
import { GET } from "@/app/api/admin/kyc/document/route";
import { UnauthorizedError } from "@/lib/auth/session";

const mocks = vi.hoisted(() => ({ get: vi.fn(), requireApiAdmin: vi.fn() }));
vi.mock("@vercel/blob", () => ({ get: mocks.get }));
vi.mock("@/lib/auth/session", () => ({
  requireApiAdmin: mocks.requireApiAdmin,
  UnauthorizedError: class extends Error {},
}));

const ownerId = "cf11f74d-9b6c-4ae0-ac6c-705f345cc23c";
const actorId = "72336894-b250-44e5-ba95-be7bf399f50f";
const filename = "government_id_document.pdf";

function request(path = `kyc/${ownerId}/${filename}`) {
  return new NextRequest(new URL(documentUrl(actorId, path), "https://example.test"));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("SESSION_SECRET", "a".repeat(32));
  vi.stubEnv("STORAGE_PROVIDER", "vercel-blob");
  mocks.requireApiAdmin.mockResolvedValue({ id: actorId });
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe("admin KYC document view audit", () => {
  it("logs the administrator and owner when serving the private document", async () => {
    mocks.get.mockResolvedValue({
      stream: new Response("document").body,
      blob: { contentType: "application/pdf" },
    });
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("document");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(mocks.get).toHaveBeenCalledWith(`kyc/${ownerId}/${filename}`, {
      access: "private",
      useCache: false,
    });
    expect(console.info).toHaveBeenCalledTimes(1);
    const [record] = vi.mocked(console.info).mock.calls[0];
    expect(JSON.parse(record)).toEqual({
      event: "kyc.document.view",
      actorId,
      ownerId,
      timestamp: expect.any(String),
    });
  });

  it("rejects unauthorized requests before fetching the document", async () => {
    mocks.requireApiAdmin.mockRejectedValue(new UnauthorizedError());
    expect((await GET(request())).status).toBe(403);
    expect(mocks.get).not.toHaveBeenCalled();
    expect(console.info).not.toHaveBeenCalled();
  });

  it("rejects invalid document paths and skips the success log for missing files", async () => {
    expect((await GET(request(`kyc/${ownerId}/..`))).status).toBe(400);
    expect(mocks.get).not.toHaveBeenCalled();
    mocks.get.mockResolvedValue(null);
    expect((await GET(request())).status).toBe(404);
    expect(console.info).not.toHaveBeenCalled();
  });
});

it("rejects expired and transferred links before storage access", async () => {
  const expired = request();
  const now = Date.now();
  vi.spyOn(Date, "now").mockReturnValue(now + 301_000);
  expect((await GET(expired)).status).toBe(403);
  mocks.requireApiAdmin.mockResolvedValue({ id: ownerId });
  expect((await GET(request())).status).toBe(403);
  expect(mocks.get).not.toHaveBeenCalled();
});
