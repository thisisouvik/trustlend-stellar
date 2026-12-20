import { rpc } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getLedgerTimeSecs } from "@/lib/stellar/server-contract";

describe("getLedgerTimeSecs", () => {
  beforeEach(() => {
    vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_999);
  });

  afterEach(() => vi.restoreAllMocks());

  it("uses the RPC close time in seconds, independent of the ledger sequence and local clock", async () => {
    const latest = vi.spyOn(rpc.Server.prototype, "getLatestLedger").mockResolvedValue({
      sequence: 12345,
      closeTime: "1784671645",
    } as rpc.Api.GetLatestLedgerResponse);

    await expect(getLedgerTimeSecs()).resolves.toBe(1_784_671_645);
    expect(latest).toHaveBeenCalledOnce();
  });

  it("reads the raw RPC timestamp when the SDK cannot decode the ledger XDR", async () => {
    const raw = vi.spyOn(rpc.Server.prototype, "_getLatestLedger").mockResolvedValue({
      id: "a".repeat(64),
      sequence: 12345,
      protocolVersion: "30",
      closeTime: "1784671645",
      headerXdr: "AAAA",
      metadataXdr: "AAAA",
    });
    await expect(getLedgerTimeSecs()).resolves.toBe(1_784_671_645);
    expect(raw).toHaveBeenCalledTimes(2);
  });

  it.each([undefined, "", "invalid", "-1", "0", "12.5", "1784671645000"])(
    "uses whole system seconds when RPC returns closeTime %j",
    async (closeTime) => {
      vi.spyOn(rpc.Server.prototype, "getLatestLedger").mockResolvedValue({
        closeTime,
      } as rpc.Api.GetLatestLedgerResponse);
      await expect(getLedgerTimeSecs()).resolves.toBe(1_800_000_000);
    },
  );

  it("falls back to the system clock if the RPC request fails", async () => {
    vi.spyOn(rpc.Server.prototype, "getLatestLedger").mockRejectedValue(new Error("offline"));
    await expect(getLedgerTimeSecs()).resolves.toBe(1_800_000_000);
  });
});
