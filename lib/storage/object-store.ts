import { get, put } from "@vercel/blob";
import { requestS3 } from "./s3";

export function storageProvider() {
  const provider = process.env.STORAGE_PROVIDER || (process.env.S3_ENDPOINT ? "s3" : "vercel-blob");
  if (provider !== "s3" && provider !== "vercel-blob") throw new Error("Unsupported STORAGE_PROVIDER");
  return provider;
}

export function isDocumentStorageConfigured(): boolean {
  return storageProvider() === "s3"
    ? Boolean(process.env.S3_ENDPOINT && process.env.S3_BUCKET &&
        process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY)
    : Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

export async function saveKycDocument(path: string, file: File, contentType: string) {
  if (storageProvider() === "vercel-blob") {
    await put(path, file, { access: "private", contentType, addRandomSuffix: false });
    return { pathname: path };
  }

  const result = await requestS3("PUT", path, await file.arrayBuffer(), contentType);
  await result.body?.cancel();
  if (!result.ok) throw new Error(`S3 document upload returned ${result.status}`);
  return { pathname: path };
}

export async function readKycDocument(path: string) {
  if (storageProvider() === "vercel-blob") {
    const result = await get(path, { access: "private", useCache: false });
    return result?.stream ? { stream: result.stream, contentType: result.blob.contentType } : null;
  }

  const result = await requestS3("GET", path);
  if (!result.ok) {
    await result.body?.cancel();
    if (result.status === 404) return null;
    throw new Error(`S3 document read returned ${result.status}`);
  }

  if (!result.body) return null;
  return { stream: result.body, contentType: result.headers.get("content-type") };
}
