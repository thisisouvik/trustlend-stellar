import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { requestS3 } from "@/lib/storage/s3";

beforeEach(() => {
  vi.stubEnv("S3_ENDPOINT", "http://minio:9000");
  vi.stubEnv("S3_BUCKET", "trustlend-kyc");
  vi.stubEnv("S3_REGION", "us-east-1");
  vi.stubEnv("S3_ACCESS_KEY_ID", "trustlend-app");
  vi.stubEnv("S3_SECRET_ACCESS_KEY", "test-secret");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("signs the encoded S3 object path, headers and upload payload", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-18T14:00:00Z"));
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response());
  vi.stubGlobal("fetch", fetchMock);
  const body = new TextEncoder().encode("%PDF-1.7\n").buffer;

  await requestS3("PUT", "kyc/user/ID #2.pdf", body, "application/pdf");

  const [url, request] = fetchMock.mock.calls[0];
  expect(url.toString()).toBe("http://minio:9000/trustlend-kyc/kyc/user/ID%20%232.pdf");
  expect(request).toMatchObject({ method: "PUT", body, redirect: "error" });
  const headers = new Headers(request?.headers);
  expect(headers.get("if-none-match")).toBe("*");
  expect(headers.get("x-amz-content-sha256")).toBe("0716f9264c9fe19f5d7455276107f3ddcc1d3497f63d60689a73558ae8a1bf5e");
  expect(headers.get("authorization")).toBe(
    "AWS4-HMAC-SHA256 Credential=trustlend-app/20261218/us-east-1/s3/aws4_request, " +
    "SignedHeaders=content-type;host;if-none-match;x-amz-content-sha256;x-amz-date, " +
    "Signature=438c4410064b1c243cc993ddaec2feada6e76cd6b98b4f31a037d5361b5d4f04",
  );
});

it("rejects paths that would escape the configured bucket before sending credentials", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  await expect(requestS3("GET", "../outside.pdf")).rejects.toThrow("Invalid S3 document key");
  expect(fetchMock).not.toHaveBeenCalled();
});

it("round trips a private object through the selected provider without returning a bucket URL", async () => {
  vi.stubEnv("STORAGE_PROVIDER", "s3");
  const { saveKycDocument, readKycDocument } = await import("@/lib/storage/object-store");
  const fetchMock = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response())
    .mockResolvedValueOnce(new Response("%PDF", { headers: { "content-type": "application/pdf" } }));
  vi.stubGlobal("fetch", fetchMock);
  const key = "kyc/user/id.pdf";
  expect(await saveKycDocument(key, new File(["%PDF"], "id.pdf"), "application/pdf"))
    .toEqual({ pathname: key });
  const result = await readKycDocument(key);
  expect(await new Response(result?.stream).text()).toBe("%PDF");
  expect(fetchMock.mock.calls.map(([, options]) => options?.method)).toEqual(["PUT", "GET"]);
});
