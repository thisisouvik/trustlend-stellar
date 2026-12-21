import { Keypair, rpc, xdr, type FeeBumpTransaction, type Transaction } from "@stellar/stellar-sdk";

export function createRpcServer(network: "testnet" | "futurenet" = "testnet"): rpc.Server {
  const url = process.env.NEXT_PUBLIC_SOROBAN_RPC_URL ??
    (network === "futurenet" ? "https://rpc-futurenet.stellar.org" : "https://soroban-testnet.stellar.org");
  return new rpc.Server(url, { allowHttp: url.startsWith("http://") });
}

/** Only request funding when the account is confirmed absent. */
export async function accountExists(server: rpc.Server, address: string): Promise<boolean> {
  try {
    await server.getAccount(address);
    return true;
  } catch (error) {
    // SDK v16 also reports transport failures as "Account not found". A direct
    // ledger lookup distinguishes an empty result from an unavailable RPC.
    if (!(error instanceof Error) || error.message !== `Account not found: ${address}`) throw error;
    const key = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({
      accountId: Keypair.fromPublicKey(address).xdrPublicKey(),
    }));
    const { entries } = await server.getLedgerEntries(key);
    return entries.length > 0;
  }
}

/** The transaction may still settle. Keep the withdrawal reserved until reconciled. */
export class PaymentPendingError extends Error {
  constructor(readonly hash: string, cause?: unknown) {
    super(`Payment confirmation pending for ${hash}`, { cause });
    this.name = "PaymentPendingError";
  }
}

/** RPC submission only queues a payment. Wait for it to be applied to a ledger. */
export async function submitPayment(
  server: rpc.Server,
  tx: Transaction | FeeBumpTransaction,
): Promise<{ hash: string }> {
  // If the response is lost, look up the signed transaction by its local
  // hash. Submitting it again could race with the original payment.
  const sent = await server.sendTransaction(tx).catch(() => null);
  if (sent && sent.status !== "PENDING" && sent.status !== "DUPLICATE") {
    throw new Error(`Payment submission rejected (${sent.status}): ${sent.hash}`);
  }

  const hash = sent?.hash ?? Buffer.from(tx.hash()).toString("hex");
  const result = await server.pollTransaction(hash, { attempts: 30 }).catch((error) => {
    throw new PaymentPendingError(hash, error);
  });
  if (result.status === "FAILED") throw new Error(`Payment failed on-chain: ${hash}`);
  if (result.status !== "SUCCESS") throw new PaymentPendingError(hash);
  return { hash };
}
