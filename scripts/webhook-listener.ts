#!/usr/bin/env -S npx tsx

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { eq } from "drizzle-orm";
import { rpc, scValToNative } from "@stellar/stellar-sdk";
import { getDb } from "@/lib/db/client";
import { webhookEndpoints } from "@/lib/db/schema";
import { enqueueWebhook } from "@/lib/worker/queue";
import { postWebhook } from "@/lib/webhooks/destination";

// ─── .env loader ─────────────────────────────────────────────────────────────
function loadEnv(filePath: string): void {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const idx = line.indexOf("=");
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim();
    const value = line.slice(idx + 1).trim();
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadEnv(path.resolve(process.cwd(), ".env.local"));
loadEnv(path.resolve(process.cwd(), ".env.contracts"));

const RPC_URL = process.env.NEXT_PUBLIC_SOROBAN_RPC_URL || "https://soroban-testnet.stellar.org";
const LENDING_CONTRACT_ID = process.env.NEXT_PUBLIC_LENDING_CONTRACT_ID;

const LARGE_LOAN_THRESHOLD_XLM = parseInt(process.env.LARGE_LOAN_THRESHOLD_XLM || "10000", 10);
const POLL_INTERVAL_MS = 5000;

const db = getDb();
if (!db) {
  throw new Error("DATABASE_URL is not configured.");
}

const server = new rpc.Server(RPC_URL, { allowHttp: RPC_URL.startsWith("http://") });

/** Formats a Discord embed message */
function formatDiscordPayload(topic: string, eventData: Record<string, unknown>) {
  let title = "TrustLend Event";
  let color = 16777215; // White
  const fields: Record<string, unknown>[] = [];
  
  if (topic === "loan_originated") {
    title = "🚨 Large Loan Originated! 🚨";
    color = 3066993; // Green
    
    fields.push({ name: "Borrower", value: `\`${eventData.borrower}\``, inline: false });
    
    if (eventData.amountXLM) {
      fields.push({ name: "Amount", value: `${eventData.amountXLM} XLM`, inline: true });
    }
  } else if (topic === "liquidation_warning") {
    title = "⚠️ Liquidation Warning ⚠️";
    color = 15158332; // Red
    
    fields.push({ name: "Loan ID", value: `\`${eventData.loanId}\``, inline: true });
    if (eventData.healthFactor) {
      fields.push({ name: "Health Factor", value: `${eventData.healthFactor}`, inline: true });
    }
  }

  return {
    content: null,
    embeds: [
      {
        title,
        color,
        fields,
        footer: { text: "TrustLend Automations" },
        timestamp: new Date().toISOString()
      }
    ]
  };
}

/** Formats a Telegram message */
function formatTelegramPayload(topic: string, eventData: Record<string, unknown>) {
  let text = "TrustLend Event\n";
  if (topic === "loan_originated") {
    text = `🚨 *Large Loan Originated!* 🚨\n\n*Borrower:* \`${eventData.borrower}\`\n`;
    if (eventData.amountXLM) {
      text += `*Amount:* ${eventData.amountXLM} XLM\n`;
    }
  } else if (topic === "liquidation_warning") {
    text = `⚠️ *Liquidation Warning* ⚠️\n\n*Loan ID:* \`${eventData.loanId}\`\n`;
    if (eventData.healthFactor) {
      text += `*Health Factor:* ${eventData.healthFactor}\n`;
    }
  }
  return { parse_mode: "Markdown", text };
}

/** Broadcasts message to all active webhooks subscribed to the topic */
async function dispatchWebhooks(eventId: string, topic: string, eventData: Record<string, unknown>) {
  let webhooks: Array<{ id: string; name: string; topic: string; platform: string; url: string }>;
  try {
    webhooks = await db!.select().from(webhookEndpoints).where(eq(webhookEndpoints.isActive, true));
  } catch (err) {
    console.error("[webhooks-listener] Failed to fetch webhooks", err instanceof Error ? err.message : err);
    return;
  }

  if (webhooks.length === 0) return;

  const discordPayload = formatDiscordPayload(topic, eventData);
  const telegramPayload = formatTelegramPayload(topic, eventData);

  for (const hook of webhooks) {
    // Basic topic matching: 'all' or exact match
    if (hook.topic !== "all" && hook.topic !== topic) continue;
    
    const payloads = {
      discord: discordPayload,
      telegram: telegramPayload,
      slack: { topic, data: eventData },
      custom: { topic, data: eventData },
    };
    const payload = Object.hasOwn(payloads, hook.platform)
      ? payloads[hook.platform as keyof typeof payloads]
      : undefined;
    if (payload) {
      if (process.env.REDIS_URL || process.env.VALKEY_HOST) {
        await enqueueWebhook({ endpointId: hook.id, platform: hook.platform, topic, payload }, eventId);
        continue;
      }
      void postWebhook(hook.url, payload).catch(() => {
        console.error("Webhook delivery failed for %s (%s)", hook.name, hook.platform);
      });
    }
  }
}

async function startListener() {
  if (!LENDING_CONTRACT_ID) {
    throw new Error("NEXT_PUBLIC_LENDING_CONTRACT_ID is not set.");
  }
  
  console.log(`[webhooks-listener] Listening to contract ${LENDING_CONTRACT_ID}`);
  
  let latestLedger = 0;
  try {
    const latest = await server.getLatestLedger();
    latestLedger = latest.sequence;
  } catch (err) {
    console.warn("Failed to get latest ledger, starting from 0");
  }

  setInterval(async () => {
    try {
      if (latestLedger === 0) {
          const latest = await server.getLatestLedger();
          latestLedger = latest.sequence;
          return;
      }

      const eventsResponse = await server.getEvents({
        startLedger: latestLedger,
        filters: [
          {
            type: "contract",
            contractIds: [LENDING_CONTRACT_ID]
          }
        ],
        limit: 100
      });

      if (eventsResponse.events) {
        for (const evt of eventsResponse.events) {
          // Track ledger
          if (evt.ledger > latestLedger) latestLedger = evt.ledger;
          if (evt.type !== "contract") continue;

          let topicName: unknown;
          let action: unknown;
          let data: unknown;
          try {
            [topicName, action] = evt.topic.slice(0, 2).map(scValToNative);
            data = scValToNative(evt.value);
          } catch {
            continue;
          }

          let borrower: unknown;
          let amount: unknown;
          if (topicName === "loan" && action === "active" && typeof data === "number") {
            const { readOnchainLoan } = await import("@/lib/stellar/onchain-lifecycle");
            const loan = await readOnchainLoan(data);
            borrower = loan.borrower;
            amount = loan.amountStroops;
          } else if (topicName === "loan_originated" && data && typeof data === "object") {
            const loan = data as Record<string, unknown>;
            borrower = loan.borrower;
            amount = loan.amount ?? loan.principal_amount;
          } else {
            continue;
          }

          const amountXLM = typeof amount === "bigint" ? Number(amount) / 10_000_000 : 0;
          if (amountXLM >= LARGE_LOAN_THRESHOLD_XLM) {
            await dispatchWebhooks(evt.id, "loan_originated", {
              borrower: typeof borrower === "string" ? borrower : "Unknown",
              amountXLM,
            });
          }
          // Note: Add other events like liquidation_warning checking here as the protocol evolves
        }
      }
      
      latestLedger++; // Advance to next ledger to avoid fetching same events endlessly
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("[webhooks-listener] Error fetching events:", msg);
    }
  }, POLL_INTERVAL_MS);
}

const isDirectRun = (() => {
  try { return import.meta.url === `file://${process.argv[1]}`; } 
  catch { return false; }
})();

if (isDirectRun) {
  startListener().catch(err => {
    console.error("Fatal error:", err);
    process.exit(1);
  });
}
