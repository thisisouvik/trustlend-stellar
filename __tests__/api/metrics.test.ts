import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/metrics/route";

// Mock the metrics module so we don't hit prom-client internals in tests
const mockGenerateMetricsResponse = vi.fn();

vi.mock("@/lib/monitoring/metrics", () => ({
  generateMetricsResponse: () => mockGenerateMetricsResponse(),
}));

vi.mock("@/lib/rate-limit", () => ({
  enforceRouteRateLimit: vi.fn().mockResolvedValue(null),
}));

function authorizedRequest() {
  return new NextRequest("http://localhost/api/metrics", {
    headers: { authorization: "Bearer scrape-token" },
  });
}

describe("GET /api/metrics", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGenerateMetricsResponse.mockReset();
    vi.stubEnv("METRICS_BEARER_TOKEN", "scrape-token");
    vi.stubEnv("ADMIN_SECRET_KEY", "admin-secret");
    vi.stubEnv("RATE_LIMIT_WHITELIST", "");
    vi.stubEnv("METRICS_TRUSTED_IP_HEADER", "");
    vi.stubEnv("VERCEL", "");
  });

  afterEach(() => vi.unstubAllEnvs());

  it("returns 401 before generating metrics for an anonymous caller", async () => {
    const response = await GET(new NextRequest("http://localhost/api/metrics"));
    expect(response.status).toBe(401);
    expect(mockGenerateMetricsResponse).not.toHaveBeenCalled();
  });

  it("accepts the admin token only when no dedicated token is configured", async () => {
    const request = new NextRequest("http://localhost/api/metrics", {
      headers: { authorization: "Bearer admin-secret" },
    });
    expect((await GET(request)).status).toBe(401);
    vi.stubEnv("METRICS_BEARER_TOKEN", "");
    mockGenerateMetricsResponse.mockResolvedValue("");
    expect((await GET(request)).status).toBe(200);
  });

  it.each(["192.0.2.8", "198.51.100.5", "2001:db8::3"])(
    "accepts a trusted proxy IP matching the allowlist (%s)",
    async (ip) => {
      vi.stubEnv("RATE_LIMIT_WHITELIST", "192.0.2.8,198.51.100.0/24,2001:db8::/48");
      vi.stubEnv("METRICS_TRUSTED_IP_HEADER", "x-trusted-client-ip");
      mockGenerateMetricsResponse.mockResolvedValue("");
      const request = new NextRequest("http://localhost/api/metrics", {
        headers: { "x-trusted-client-ip": ip },
      });
      expect((await GET(request)).status).toBe(200);
    },
  );

  it("rejects a forwarded IP without a trusted proxy configuration", async () => {
    vi.stubEnv("RATE_LIMIT_WHITELIST", "192.0.2.8");
    const request = new NextRequest("http://localhost/api/metrics", {
      headers: { "x-forwarded-for": "192.0.2.8" },
    });
    expect((await GET(request)).status).toBe(401);
  });

  it("returns 200 with prometheus content-type on success", async () => {
    const fakeMetrics = [
      "# HELP http_requests_total Total number of HTTP requests",
      "# TYPE http_requests_total counter",
      "http_requests_total 42",
      "",
      "# HELP process_memory_bytes Node.js process memory usage",
      "# TYPE process_memory_bytes gauge",
      "process_memory_bytes{memory_type=\"heap_used\"} 1048576",
    ].join("\n");

    mockGenerateMetricsResponse.mockResolvedValue(fakeMetrics);

    const response = await GET(authorizedRequest());

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");

    const text = await response.text();
    expect(text).toContain("# HELP http_requests_total");
    expect(text).toContain("http_requests_total 42");
    expect(text).toContain("process_memory_bytes");
  });

  it("returns valid prometheus exposition format with comments and types", async () => {
    const metricsBlock = [
      "# HELP http_request_duration_seconds Duration of HTTP requests in seconds",
      "# TYPE http_request_duration_seconds histogram",
      "http_request_duration_seconds_bucket{le=\"0.005\"} 0",
      "http_request_duration_seconds_bucket{le=\"+Inf\"} 10",
      "http_request_duration_seconds_count 10",
      "http_request_duration_seconds_sum 3.5",
    ].join("\n");

    mockGenerateMetricsResponse.mockResolvedValue(metricsBlock);

    const response = await GET(authorizedRequest());
    const text = await response.text();

    // Every line should be valid Prometheus exposition format:
    // - Lines starting with # are comments/type/help
    // - Metric lines match `metric_name{...} value`
    const lines = text.split("\n").filter((l) => l.trim().length > 0);
    for (const line of lines) {
      const isValid =
        line.startsWith("#") ||
        /^[a-zA-Z_:][a-zA-Z0-9_:]*(\{.*\})?\s+/.test(line);
      expect(isValid, `Invalid prometheus line: ${line}`).toBe(true);
    }
  });

  it("returns 500 when metrics generation fails", async () => {
    mockGenerateMetricsResponse.mockRejectedValue(new Error("Registry error"));

    const response = await GET(authorizedRequest());

    expect(response.status).toBe(500);

    const body = await response.json();
    expect(body).toHaveProperty("error", "Failed to generate metrics");
  });

  it("returns 500 with generic message when non-error is thrown", async () => {
    mockGenerateMetricsResponse.mockRejectedValue("string error");

    const response = await GET(authorizedRequest());

    expect(response.status).toBe(500);

    const body = await response.json();
    expect(body).toHaveProperty("error", "Failed to generate metrics");
  });

  it("includes process_memory_bytes metrics in the output", async () => {
    const metricsWithMemory = [
      "# HELP process_memory_bytes Node.js process memory usage in bytes",
      "# TYPE process_memory_bytes gauge",
      'process_memory_bytes{memory_type="rss"} 12345678',
      'process_memory_bytes{memory_type="heap_total"} 9876543',
      'process_memory_bytes{memory_type="heap_used"} 5432109',
      'process_memory_bytes{memory_type="external"} 123456',
    ].join("\n");

    mockGenerateMetricsResponse.mockResolvedValue(metricsWithMemory);

    const response = await GET(authorizedRequest());
    const text = await response.text();

    expect(text).toContain('memory_type="rss"');
    expect(text).toContain('memory_type="heap_total"');
    expect(text).toContain('memory_type="heap_used"');
    expect(text).toContain('memory_type="external"');
  });

  it("handles empty metrics gracefully", async () => {
    mockGenerateMetricsResponse.mockResolvedValue("");

    const response = await GET(authorizedRequest());

    expect(response.status).toBe(200);

    const text = await response.text();
    expect(text).toBe("");
  });
});
