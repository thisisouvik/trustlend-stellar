import { createHash, timingSafeEqual } from "node:crypto";
import { BlockList, isIP } from "node:net";

function isAllowlisted(request: Request): boolean {
  // A self-hosted proxy must overwrite the configured header and prevent
  // direct access to the app. On Vercel use the platform's original client IP.
  const header = process.env.METRICS_TRUSTED_IP_HEADER?.trim()
    || (process.env.VERCEL === "1" ? "x-vercel-forwarded-for" : null);
  const ip = header ? request.headers.get(header)?.trim() : undefined;
  const version = ip ? isIP(ip) : 0;
  if (!ip || !version) return false;

  const family = version === 4 ? "ipv4" : "ipv6";
  const allowed = new BlockList();
  for (const entry of (process.env.RATE_LIMIT_WHITELIST ?? "").split(",")) {
    const [address, prefix, ...rest] = entry.trim().split("/");
    if (rest.length || isIP(address) !== version) continue;
    if (prefix === undefined) {
      allowed.addAddress(address, family);
    } else if (/^\d{1,3}$/.test(prefix) && Number(prefix) <= (version === 4 ? 32 : 128)) {
      allowed.addSubnet(address, Number(prefix), family);
    }
  }
  return allowed.check(ip, family);
}

export function canReadMetrics(request: Request): boolean {
  const secret = process.env.METRICS_BEARER_TOKEN?.trim() || process.env.ADMIN_SECRET_KEY?.trim();
  const auth = request.headers.get("authorization");
  if (secret && auth) {
    const received = createHash("sha256").update(auth).digest();
    const expected = createHash("sha256").update(`Bearer ${secret}`).digest();
    if (timingSafeEqual(received, expected)) return true;
  }
  return isAllowlisted(request);
}
