import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { uploadKYCDocument } from "@/app/actions/kyc-upload";

const mocks = vi.hoisted(() => ({
  put: vi.fn(),
  randomUUID: vi.fn(),
  update: vi.fn(),
  set: vi.fn(),
  where: vi.fn(),
}));

vi.mock("node:crypto", async (importOriginal) => ({
  ...await importOriginal<typeof import("node:crypto")>(),
  randomUUID: mocks.randomUUID,
}));
vi.mock("@vercel/blob", () => ({ put: mocks.put }));
vi.mock("drizzle-orm", () => ({ eq: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({
  getSessionUser: async () => ({ id: "cf11f74d-9b6c-4ae0-ac6c-705f345cc23c" }),
}));
vi.mock("@/lib/db/client", () => ({ getDb: () => ({ update: mocks.update }) }));
vi.mock("@/lib/db/schema", () => ({ profiles: { id: "id" } }));

function upload(bytes: number[], filename: string, type: string) {
  const data = new FormData();
  data.set("government_id", new File([Uint8Array.from(bytes)], filename, { type }));
  return uploadKYCDocument(data);
}

const jpeg = [0xff, 0xd8, 0xff];
const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const webp = [0x52, 0x49, 0x46, 0x46, 16, 0, 0, 0, 0x57, 0x45, 0x42, 0x50];
const pdf = [0x25, 0x50, 0x44, 0x46];
const objectPrefix = "kyc/cf11f74d-9b6c-4ae0-ac6c-705f345cc23c/government_id_";
const uuid = "bcb2ecd2-c9cb-48ba-bcd3-cfda478b92b4";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", "test-token");
  vi.spyOn(console, "log").mockImplementation(() => {});
  mocks.randomUUID.mockReturnValue(uuid);
  mocks.put.mockImplementation(async (pathname: string) => ({
    pathname,
    url: "https://example.test/document",
  }));
  mocks.update.mockReturnValue({ set: mocks.set });
  mocks.set.mockReturnValue({ where: mocks.where });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("KYC upload signatures", () => {
  it.each([
    { bytes: jpeg, name: "original.JPEG", mime: "image/jpeg", extension: "jpg" },
    { bytes: png, name: "id.png", mime: "image/png", extension: "png" },
    { bytes: webp, name: "card.webp", mime: "image/webp", extension: "webp" },
    { bytes: pdf, name: "passport", mime: "application/pdf", extension: "pdf" },
  ])("stores $mime with a UUID and canonical extension", async ({ bytes, name, mime, extension }) => {
    const path = objectPrefix + uuid + "." + extension;
    expect(await upload(bytes, name, mime)).toEqual({ success: true, path });
    expect(mocks.randomUUID).toHaveBeenCalledTimes(1);
    expect(mocks.put).toHaveBeenCalledWith(path, expect.any(File), {
      access: "private",
      contentType: mime,
      addRandomSuffix: false,
    });
    expect(mocks.set).toHaveBeenCalledWith(expect.objectContaining({
      governmentIdIpfsHash: path,
      kycStatus: "submitted",
    }));
  });

  it.each([
    { bytes: [60, 104, 116, 109, 108], name: "id.png", mime: "image/png" },
    { bytes: jpeg, name: "id.png", mime: "image/png" },
    { bytes: png, name: "id.pdf", mime: "image/png" },
    { bytes: png, name: "id.html", mime: "image/png" },
    { bytes: png.slice(0, 4), name: "id.png", mime: "image/png" },
    { bytes: webp.slice(0, 8), name: "id.webp", mime: "image/webp" },
    { bytes: [...webp.slice(0, 8), 0x41, 0x56, 0x49, 0x20], name: "id.webp", mime: "image/webp" },
    { bytes: [], name: "empty.pdf", mime: "application/pdf" },
  ])("rejects invalid or conflicting $name content before upload", async ({ bytes, name, mime }) => {
    expect(await upload(bytes, name, mime)).toMatchObject({ success: false, error: expect.stringMatching(/Invalid file type/) });
    expect(mocks.put).not.toHaveBeenCalled();
    expect(mocks.randomUUID).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("rejects a non-file form entry", async () => {
    const data = new FormData();
    data.set("government_id", "file.pdf");
    expect(await uploadKYCDocument(data)).toEqual({ success: false, error: "No file provided" });
    expect(mocks.put).not.toHaveBeenCalled();
  });
});
