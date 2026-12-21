import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { webhookEndpoints } from "@/lib/db/schema";
import { postWebhook } from "@/lib/webhooks/destination";
import { runDefaultManagement } from "@/lib/scheduler/default-management";
import { runPaymentDueScheduler } from "@/lib/scheduler/payment-due";
import { runDailyReputationRecalculation } from "@/lib/reputation/daily-sync";
import { getAdminKeypair } from "@/lib/stellar/server-contract";
import { loadConfig, runLiquidationKeeper } from "@/scripts/liquidation-keeper";
import { createDefaultSources } from "@/lib/oracle/sources";
import {
  createDryRunPublisher, createInitialState, loadOracleConfig, runOracleCycle,
} from "@/scripts/price-oracle-keeper";
import type { Delivery } from "./queue";

const state = createInitialState();
export const keepers = {
  "price-oracle": {
    every: 5000,
    run: async (signal: AbortSignal) => {
      const sources = createDefaultSources();
      if (!sources.length) throw new Error("No price sources enabled");
      // Match the HTTP endpoint's publisher until on-chain writes are supported.
      const result = await runOracleCycle(loadOracleConfig(["--once"]), sources,
        createDryRunPublisher(), state, Date.now(), { signal });
      return result.failed + result.unavailable;
    },
  },
  liquidation: {
    every: 30_000,
    run: async (signal: AbortSignal) =>
      (await runLiquidationKeeper(loadConfig([]), getAdminKeypair(), { signal })).failed,
  },
  "default-management": {
    every: 60_000,
    run: async (signal: AbortSignal) => (await runDefaultManagement({ signal })).failed,
  },
  "payment-due": {
    every: 300_000,
    run: async (signal: AbortSignal) => (await runPaymentDueScheduler({ signal })).failed,
  },
  "reputation-scoring": {
    every: 3_600_000,
    run: async (signal: AbortSignal) => (await runDailyReputationRecalculation({ signal })).errors,
  },
};

export async function deliver(data: Delivery) {
  const db = getDb();
  if (!db) throw new Error("Database unavailable");
  const [hook] = await db.select().from(webhookEndpoints)
    .where(eq(webhookEndpoints.id, data.endpointId)).limit(1);
  if (!hook?.isActive || hook.platform !== data.platform ||
      (hook.topic !== "all" && hook.topic !== data.topic)) return;
  await postWebhook(hook.url, data.payload);
}
