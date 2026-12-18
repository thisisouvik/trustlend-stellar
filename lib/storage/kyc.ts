import { get, put } from "@vercel/blob";
import { requestS3 } from "./s3";

export function isDocumentStorageConfigured(): boolean {
  return Boolean(process.env.S3_ENDPOINT || process.env.BLOB_READ_WRITE_TOKEN);
}

export async function saveKycDocument(path: string, file: File, contentType: string) {
  if (!process.env.S3_ENDPOINT) {
    return put(path, file, { access: "private", contentType, addRandomSuffix: false });
  }

  const result = await requestS3("PUT", path, await file.arrayBuffer(), contentType);
  await result.body?.cancel();
  if (!result.ok) throw new Error(`S3 document upload returned ${result.status}`);
  return {
    pathname: path,
    url: `/api/admin/kyc/document?path=${encodeURIComponent(path)}`,
  };
}

export async function readKycDocument(path: string) {
  if (!process.env.S3_ENDPOINT) {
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
