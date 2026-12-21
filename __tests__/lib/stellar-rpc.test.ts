import { Account, Keypair, rpc } from "@stellar/stellar-sdk";
import { assert, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { payoutFromPlatformWallet } from "@/lib/stellar/platform-wallet";
import { accountExists, createRpcServer, PaymentPendingError } from "@/lib/stellar/rpc";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("deployment funding check", () => {
  const address = Keypair.random().publicKey();

  it("recognizes a funded account through the configured RPC endpoint", async () => {
    vi.stubEnv("NEXT_PUBLIC_SOROBAN_RPC_URL", "http://localhost:8000/rpc");
    const server = createRpcServer();
    expect(server.serverURL.href).toBe("http://localhost:8000/rpc");
    const getAccount = vi.spyOn(server, "getAccount").mockResolvedValue(new Account(address, "1"));
    await expect(accountExists(server, address)).resolves.toBe(true);
    expect(getAccount).toHaveBeenCalledWith(address);
  });

  it("confirms the account is absent with an empty ledger lookup", async () => {
    const server = createRpcServer();
    vi.spyOn(server, "getAccount").mockRejectedValue(new Error(`Account not found: ${address}`));
    const lookup = vi.spyOn(server, "getLedgerEntries").mockResolvedValue({ entries: [], latestLedger: 1 });
    await expect(accountExists(server, address)).resolves.toBe(false);
    const key = lookup.mock.calls[0][0];
    assert(key.type === "account");
    expect(key.account.accountId).toEqual(Keypair.fromPublicKey(address).xdrPublicKey());
  });

  it("does not treat an RPC outage as an unfunded account", async () => {
    const server = createRpcServer();
    vi.spyOn(server, "getAccount").mockRejectedValue(new Error(`Account not found: ${address}`));
    vi.spyOn(server, "getLedgerEntries").mockRejectedValue(new Error("offline"));
    await expect(accountExists(server, address)).rejects.toThrow("offline");
  });
});

describe("platform wallet RPC payouts", () => {
  const signer = Keypair.random();
  const payout = { destination: Keypair.random().publicKey(), amountXlm: 1.25, memo: "TL-WDR:123" };
  const hash = "a".repeat(64);
  const { SUCCESS, FAILED, NOT_FOUND } = rpc.Api.GetTransactionStatus;

  beforeEach(() => {
    vi.stubEnv("PLATFORM_WALLET_SECRET", signer.secret());
    vi.stubEnv("NEXT_PUBLIC_PLATFORM_STELLAR_ADDRESS", signer.publicKey());
    vi.spyOn(rpc.Server.prototype, "getAccount").mockResolvedValue(new Account(signer.publicKey(), "42"));
  });

  function mockSubmission(status: rpc.Api.SendTransactionStatus) {
    return vi.spyOn(rpc.Server.prototype, "sendTransaction").mockResolvedValue({
      status, hash, latestLedger: 1, latestLedgerCloseTime: 1,
    });
  }

  it.each(["PENDING", "DUPLICATE"] as const)("confirms a %s payment before returning its hash", async (status) => {
    const send = mockSubmission(status);
    const poll = vi.spyOn(rpc.Server.prototype, "pollTransaction")
      .mockResolvedValue({ status: SUCCESS } as rpc.Api.GetTransactionResponse);

    await expect(payoutFromPlatformWallet(payout)).resolves.toEqual({ hash, source: signer.publicKey() });
    expect(rpc.Server.prototype.getAccount).toHaveBeenCalledWith(signer.publicKey());
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0][0]).toMatchObject({
      sequence: "43",
      operations: [{ type: "payment", destination: payout.destination, amount: "1.2500000" }],
    });
    expect(send.mock.calls[0][0].signatures).toHaveLength(1);
    expect(poll).toHaveBeenCalledWith(hash, { attempts: 30 });
  });

  it.each(["ERROR", "TRY_AGAIN_LATER"] as const)("rejects %s without polling", async (status) => {
    mockSubmission(status);
    const poll = vi.spyOn(rpc.Server.prototype, "pollTransaction");
    await expect(payoutFromPlatformWallet(payout)).rejects.toThrow(status);
    expect(poll).not.toHaveBeenCalled();
  });

  it("rejects a payment that fails on-chain", async () => {
    mockSubmission("PENDING");
    vi.spyOn(rpc.Server.prototype, "pollTransaction")
      .mockResolvedValue({ status: FAILED } as rpc.Api.GetTransactionResponse);
    await expect(payoutFromPlatformWallet(payout)).rejects.toThrow("failed on-chain");
  });

  it("keeps the hash for reconciliation if polling times out", async () => {
    mockSubmission("PENDING");
    vi.spyOn(rpc.Server.prototype, "pollTransaction")
      .mockResolvedValue({ status: NOT_FOUND } as rpc.Api.GetTransactionResponse);
    await expect(payoutFromPlatformWallet(payout)).rejects.toMatchObject({ name: "PaymentPendingError", hash });
  });

  it("polls the locally computed hash after a lost submission response", async () => {
    const send = vi.spyOn(rpc.Server.prototype, "sendTransaction").mockRejectedValue(new Error("timeout"));
    const poll = vi.spyOn(rpc.Server.prototype, "pollTransaction")
      .mockResolvedValue({ status: SUCCESS } as rpc.Api.GetTransactionResponse);
    const result = await payoutFromPlatformWallet(payout);
    expect(send).toHaveBeenCalledOnce();
    expect(result.hash).toBe(Buffer.from(send.mock.calls[0][0].hash()).toString("hex"));
    expect(poll).toHaveBeenCalledWith(result.hash, { attempts: 30 });
  });

  it("treats a lost polling response as an unknown outcome", async () => {
    mockSubmission("PENDING");
    vi.spyOn(rpc.Server.prototype, "pollTransaction").mockRejectedValue(new Error("offline"));
    await expect(payoutFromPlatformWallet(payout)).rejects.toBeInstanceOf(PaymentPendingError);
  });
});
