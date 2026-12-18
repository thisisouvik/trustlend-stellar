import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { BlockList, isIP } from "node:net";

const blockedV4 = new BlockList();
const specialV4: Array<[string, number]> = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10],
  ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24],
  ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
];
for (const [address, prefix] of specialV4) blockedV4.addSubnet(address, prefix);
blockedV4.addAddress("168.63.129.16"); // Azure platform address

const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");

const blockedV6 = new BlockList();
blockedV6.addSubnet("2001::", 23, "ipv6"); // Protocol assignments, including Teredo
blockedV6.addSubnet("2001:db8::", 32, "ipv6");
blockedV6.addSubnet("2002::", 16, "ipv6"); // 6to4
blockedV6.addSubnet("3fff::", 20, "ipv6");

function isPublic(address: string, family: number): boolean {
  if (isIP(address) !== family) return false;
  if (family === 4) return !blockedV4.check(address);
  return family === 6 && globalV6.check(address, "ipv6") && !blockedV6.check(address, "ipv6");
}

async function resolveWebhook(url: string) {
  const target = new URL(url);
  if (target.protocol !== "https:" || target.username || target.password) {
    throw new Error("Webhook destination must be an HTTPS URL without credentials");
  }

  const host = target.hostname.replace(/^\[|\]$/g, "");
  const family = isIP(host);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const addresses = family
      ? [{ address: host, family }]
      : await Promise.race([
          lookup(host, { all: true }),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error("Webhook DNS lookup timed out")), 5_000);
          }),
        ]);
    if (!addresses.length || addresses.some(({ address, family }) => !isPublic(address, family))) {
      throw new Error("Webhook destination must resolve exclusively to public IP addresses");
    }
    return { target, ...addresses[0] };
  } finally {
    clearTimeout(timer);
  }
}

export async function validateWebhookUrl(url: string): Promise<void> {
  await resolveWebhook(url);
}

export async function postWebhook(url: string, payload: unknown): Promise<void> {
  // Pin the connection to the checked DNS result and retain the original
  // hostname for the Host header, SNI and TLS certificate validation.
  const { target, address, family } = await resolveWebhook(url);
  const body = JSON.stringify(payload);
  await new Promise<void>((resolve, reject) => {
    const outgoing = request(target, {
      method: "POST",
      agent: false,
      family,
      lookup: (_hostname, _options, callback) => callback(null, address, family),
      signal: AbortSignal.timeout(10_000),
      headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) },
    }, (response) => {
      const status = response.statusCode ?? 0;
      // Consume no response body. Any redirect is handled as a delivery error.
      response.destroy();
      if (status >= 200 && status < 300) resolve();
      else reject(new Error(`Webhook responded with HTTP ${status}`));
    });
    outgoing.once("error", reject);
    outgoing.end(body);
  });
}
