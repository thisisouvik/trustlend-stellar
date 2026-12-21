import { context, propagation, SpanKind, SpanStatusCode, trace } from "@opentelemetry/api";
import { rpcDuration } from "./metrics";

type Chain = "stellar" | "evm" | "solana";
type Operation = "getAccount" | "simulateTransaction" | "sendTransaction" |
  "getTransaction" | "getLatestLedger" | "probe";

export function measureRpc<T>(chain: Chain, operation: Operation, call: () => Promise<T>): Promise<T> {
  return trace.getTracer("trustlend").startActiveSpan("rpc." + operation, {
    kind: SpanKind.CLIENT, attributes: { "rpc.system": chain, "rpc.method": operation },
  }, async (span) => {
    const stop = rpcDuration.startTimer({ chain, operation });
    try {
      const result = await call();
      stop({ outcome: "success" });
      return result;
    } catch (error) {
      stop({ outcome: "error" });
      span.setStatus({ code: SpanStatusCode.ERROR });
      throw error;
    } finally {
      span.end();
    }
  });
}

export function startRpcProbes() {
  const endpoints = [
    ["stellar", process.env.NEXT_PUBLIC_SOROBAN_RPC_URL, "getHealth"],
    ["evm", process.env.NEXT_PUBLIC_EVM_RPC_URL, "eth_blockNumber"],
    ["solana", process.env.NEXT_PUBLIC_SOLANA_RPC_URL, "getHealth"],
  ] as const;
  function probe() {
    for (const [chain, url, method] of endpoints) {
      if (!url) continue;
      void measureRpc(chain, "probe", async () => {
        const headers = { "content-type": "application/json" };
        propagation.inject(context.active(), headers);
        const response = await fetch(url, {
          method: "POST", headers, redirect: "error", cache: "no-store",
          signal: AbortSignal.timeout(5000),
          body: JSON.stringify({ jsonrpc: "2.0", method, id: 1, params: chain === "stellar" ? {} : [] }),
        });
        const body = await response.json();
        if (!response.ok || body.error || body.result == null) throw new Error("RPC health probe failed");
      }).catch(() => { /* recorded in the histogram */ });
    }
  }
  probe();
  setInterval(probe, 30_000).unref();
}
