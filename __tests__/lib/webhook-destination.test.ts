import { EventEmitter } from "node:events";
import type { IncomingMessage } from "node:http";
import type { RequestOptions } from "node:https";
import type { LookupAddress } from "node:dns";
import { request } from "node:https";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { postWebhook, validateWebhookUrl } from "@/lib/webhooks/destination";

const lookup = vi.hoisted(() => vi.fn<() => Promise<LookupAddress[]>>());
vi.mock("node:dns/promises", () => ({ lookup }));
vi.mock("node:https", () => ({ request: vi.fn() }));

const dns = vi.mocked(lookup);
const send = vi.mocked(request);

describe("webhook destinations", () => {
  beforeEach(() => vi.resetAllMocks());

  it.each([
    "https://127.0.0.1/",
    "https://10.0.0.1/",
    "https://172.16.0.1/",
    "https://192.168.0.1/",
    "https://169.254.169.254/",
    "https://168.63.129.16/",
    "https://[::1]/",
    "https://[::ffff:10.0.0.1]/",
    "https://[fc00::1]/",
    "https://[fe80::1]/",
  ])("rejects non-public destination %s at registration and dispatch", async (url) => {
    await expect(validateWebhookUrl(url)).rejects.toThrow(/public IP/);
    await expect(postWebhook(url, {})).rejects.toThrow(/public IP/);
    expect(send).not.toHaveBeenCalled();
  });

  it("checks every DNS answer again at dispatch", async () => {
    const publicAddress = { address: "8.8.8.8", family: 4 };
    dns.mockResolvedValueOnce([publicAddress]).mockResolvedValueOnce([
      publicAddress,
      { address: "169.254.169.254", family: 4 },
    ]);
    const url = "https://example.com/hook";
    await expect(validateWebhookUrl(url)).resolves.toBeUndefined();
    await expect(postWebhook(url, {})).rejects.toThrow(/public IP/);
    expect(send).not.toHaveBeenCalled();
  });

  it("pins HTTP delivery to the approved IP and rejects redirects", async () => {
    dns.mockResolvedValueOnce([{ address: "8.8.8.8", family: 4 }]);
    // https.request has overloaded signatures. Simulate the URL/options/callback form.
    send.mockImplementation((...args) => {
      const [url, options, callback] = args as unknown as [
        URL,
        RequestOptions,
        (response: IncomingMessage) => void,
      ];
      expect(url.hostname).toBe("example.com");
      expect(options.agent).toBe(false);
      const pin = vi.fn();
      options.lookup?.("example.com", {}, pin);
      expect(pin).toHaveBeenCalledWith(null, "8.8.8.8", 4);

      const outgoing = Object.assign(new EventEmitter(), {
        end: () => callback({ statusCode: 302, destroy: vi.fn() } as unknown as IncomingMessage),
      });
      return outgoing as unknown as ReturnType<typeof request>;
    });
    await expect(postWebhook("https://example.com/hook", {})).rejects.toThrow("HTTP 302");
    expect(send).toHaveBeenCalledTimes(1);
    expect(dns).toHaveBeenCalledTimes(1);
  });
});
