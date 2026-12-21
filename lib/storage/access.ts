import { createHmac, timingSafeEqual } from "node:crypto";
import { configuredSessionSecret } from "@/lib/auth/session-config";

function signature(actor: string, path: string, expires: string) {
  const key = configuredSessionSecret();
  if (!key) throw new Error("Session signing unavailable");
  return createHmac("sha256", key).update(JSON.stringify(["kyc", actor, path, expires])).digest("hex");
}

export function documentUrl(actor: string, path: string) {
  const expires = String(Date.now() + 300_000);
  const query = new URLSearchParams({ expires, sig: signature(actor, path, expires), path });
  return "/api/admin/kyc/document?" + query;
}

export function validAccess(actor: string, path: string, query: URLSearchParams) {
  const expires = query.get("expires") ?? "";
  const sig = query.get("sig") ?? "";
  return Number(expires) > Date.now() && /^[a-f0-9]{64}$/.test(sig) &&
    timingSafeEqual(Buffer.from(sig), Buffer.from(signature(actor, path, expires)));
}
