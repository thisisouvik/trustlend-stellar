import { describe, expect, it } from "vitest";
import { SpanKind } from "@opentelemetry/api";
import type { ReadableSpan } from "@opentelemetry/sdk-trace-base";
import { httpMetricsProcessor } from "@/lib/monitoring/tracing";
import { measureRpc } from "@/lib/monitoring/rpc";
import { generateMetricsResponse, observePool, pools, rpcDuration } from "@/lib/monitoring/metrics";

describe("infrastructure metrics", () => {
  it("reads pool occupancy at scrape time", async () => {
    const pool = { totalCount: 6, idleCount: 1, waitingCount: 0 };
    observePool("primary", pool, 10);
    try {
      pool.waitingCount = 2;
      const metrics = await generateMetricsResponse();
      expect(metrics).toContain('trustlend_db_pool_connections{pool="primary",state="active"} 5');
      expect(metrics).toContain('trustlend_db_pool_connections{pool="primary",state="waiting"} 2');
    } finally {
      pools.delete("primary");
    }
  });

  it("records RPC failures without changing the caller's error", async () => {
    rpcDuration.reset();
    const error = new Error("private endpoint");
    await expect(measureRpc("stellar", "getAccount", async () => { throw error; })).rejects.toBe(error);
    const metrics = await generateMetricsResponse();
    expect(metrics).toContain('trustlend_rpc_duration_seconds_count{chain="stellar",operation="getAccount",outcome="error"} 1');
    expect(metrics).not.toContain(error.message);
  });

  it("keeps sensitive URL parameters out of server span labels", async () => {
    httpMetricsProcessor.onEnd({
      kind: SpanKind.SERVER, duration: [0, 1000000],
      attributes: {
        "http.route": "/api/admin/kyc/document", "http.method": "GET",
        "http.target": "/api/admin/kyc/document?sig=private-token", "http.status_code": 403,
      },
    } as unknown as ReadableSpan);
    const metrics = await generateMetricsResponse();
    expect(metrics).toContain('path="/api/admin/kyc/document"');
    expect(metrics).not.toContain("private-token");
  });
});
