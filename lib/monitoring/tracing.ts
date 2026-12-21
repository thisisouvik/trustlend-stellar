import { SpanKind } from "@opentelemetry/api";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { BatchSpanProcessor, type SpanProcessor } from "@opentelemetry/sdk-trace-base";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";
import { recordRequestMetrics } from "./metrics";
import { startRpcProbes } from "./rpc";

// Consume Next's server spans. Use route templates, never query strings or wallet IDs.
export const httpMetricsProcessor: SpanProcessor = {
  onStart() {},
  async shutdown() {},
  async forceFlush() {},
  onEnd(span) {
    if (span.kind !== SpanKind.SERVER) return;
    const a = span.attributes;
    const route = String(a["http.route"] ?? a["next.route"] ?? "");
    const url = String(a["http.target"] ?? a["http.url"] ?? "");
    if (!route.startsWith("/api/") && !/^(https?:\/\/[^/]+)?\/api\//.test(url)) return;
    const method = String(a["http.request.method"] ?? a["http.method"] ?? "UNKNOWN");
    const status = Number(a["http.response.status_code"] ?? a["http.status_code"] ?? 0);
    const [seconds, ns] = span.duration;
    recordRequestMetrics(method, route.split("?")[0] || "/api/unknown", status, seconds + ns / 1e9);
  },
};

export function startTracing() {
  const processors: SpanProcessor[] = [httpMetricsProcessor];
  if (process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT || process.env.OTEL_EXPORTER_OTLP_ENDPOINT) {
    processors.push(new BatchSpanProcessor(new OTLPTraceExporter()));
  }
  // NodeTracerProvider installs async context tracking and W3C trace propagation.
  new NodeTracerProvider({ spanProcessors: processors }).register();
  if (process.env.RPC_PROBES_ENABLED === "true") startRpcProbes();
}
