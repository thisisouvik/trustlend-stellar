import { createHash, createHmac } from "node:crypto";

type S3Method = "GET" | "PUT" | "HEAD";

function sha256(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function hmac(key: string | Buffer, value: string): Buffer {
  return createHmac("sha256", key).update(value).digest();
}

function encodeSegment(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
    "%" + character.charCodeAt(0).toString(16).toUpperCase());
}

function s3Config() {
  const { S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = process.env;
  if (!S3_ENDPOINT || !S3_BUCKET || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY) {
    throw new Error("S3 document storage configuration is incomplete");
  }
  const endpoint = new URL(S3_ENDPOINT);
  if (!["http:", "https:"].includes(endpoint.protocol) || endpoint.pathname !== "/" ||
      endpoint.search || endpoint.hash || endpoint.username || endpoint.password) {
    throw new Error("S3_ENDPOINT must be an HTTP(S) origin");
  }
  return {
    endpoint,
    bucket: S3_BUCKET,
    accessKey: S3_ACCESS_KEY_ID,
    secret: S3_SECRET_ACCESS_KEY,
    region: process.env.S3_REGION || "us-east-1",
  };
}

// AWS Signature Version 4 for path-style, single-payload S3 requests.
export async function requestS3(method: S3Method, key?: string, body?: ArrayBuffer, type?: string) {
  const { endpoint, bucket, accessKey, secret, region } = s3Config();
  const path = "/" + [bucket, ...(key === undefined ? [] : key.split("/"))].map(encodeSegment).join("/");
  const url = new URL(path, endpoint);
  if (url.pathname !== path) throw new Error("Invalid S3 document key");

  const timestamp = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const date = timestamp.slice(0, 8);
  const payloadHash = sha256(body ? Buffer.from(body) : "");
  const headers = new Headers({
    host: url.host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": timestamp,
  });
  if (type) headers.set("content-type", type);
  if (method === "PUT") headers.set("if-none-match", "*");

  const names = Array.from(headers.keys()).sort();
  const canonicalHeaders = names.map((name) => `${name}:${headers.get(name)}\n`).join("");
  const signedHeaders = names.join(";");
  const canonicalRequest = [method, path, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${date}/${region}/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", timestamp, scope, sha256(canonicalRequest)].join("\n");
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${secret}`, date), region), "s3"), "aws4_request");
  const signature = hmac(signingKey, stringToSign).toString("hex");

  headers.set("authorization",
    `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`);
  return fetch(url, {
    method,
    headers,
    body,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
}
