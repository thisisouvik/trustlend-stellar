import { getLenderDashboardMetrics, presentLenderMetrics } from "./metrics";

// Only optional reads belong here. Authentication and redirects must propagate.
export async function readSection<T>(section: string, query: PromiseLike<T>): Promise<T | null> {
  try {
    return await query;
  } catch (error) {
    // Drizzle error messages can include query parameters and account details.
    const cause = error instanceof Error ? error.cause : undefined;
    const code = cause && typeof cause === "object" && "code" in cause ? cause.code : null;
    console.error("[lender] unavailable", section,
      typeof code === "string" && /^[A-Z0-9]{5}$/.test(code) ? code : "unknown");
    return null;
  }
}

export async function lenderSummary(userId: string) {
  const metrics = await readSection("investment totals", getLenderDashboardMetrics(userId, { throwOnError: true }));
  return metrics ? presentLenderMetrics(metrics) : [];
}
