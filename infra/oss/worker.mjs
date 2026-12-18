import { createServer } from "node:http";
import { readFileSync } from "node:fs";

const appUrl = new URL(process.env.APP_INTERNAL_URL ?? "http://app:3000");
const secret = process.env.CRON_SECRET;
if (!secret?.trim()) throw new Error("CRON_SECRET is required");

const { crons } = JSON.parse(readFileSync(new URL("./vercel.json", import.meta.url), "utf8"));
const keeperPaths = new Set(["/api/cron/liquidation", "/api/cron/price-oracle"]);
const enableKeepers = process.env.ENABLE_ONCHAIN_KEEPERS === "true";
const jobs = crons.flatMap(({ path, schedule }) => {
  if (keeperPaths.has(path)) return enableKeepers ? [{ path, intervalMinutes: 5 }] : [];
  const daily = /^(\d{1,2}) (\d{1,2}) \* \* \*$/.exec(schedule);
  if (!daily || Number(daily[1]) > 59 || Number(daily[2]) > 23) {
    throw new Error(`Unsupported daily cron schedule for ${path}`);
  }
  return [{ path, minute: Number(daily[1]), hour: Number(daily[2]) }];
});

const inFlight = new Set();
let lastMinute;

async function runJob(path) {
  inFlight.add(path);
  try {
    const response = await fetch(new URL(path, appUrl), {
      method: "POST",
      headers: { authorization: `Bearer ${secret}` },
      redirect: "error",
      signal: AbortSignal.timeout(300_000),
    });
    await response.body?.cancel();
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    console.info(`[worker] ${path} completed`);
  } catch (error) {
    console.error(`[worker] ${path} failed:`, error.message);
  } finally {
    inFlight.delete(path);
  }
}

function tick() {
  const now = new Date();
  const minute = Math.floor(now.getTime() / 60_000);
  if (minute === lastMinute) return;
  lastMinute = minute;
  for (const job of jobs) {
    const due = job.intervalMinutes
      ? minute % job.intervalMinutes === 0
      : now.getUTCMinutes() === job.minute && now.getUTCHours() === job.hour;
    if (due && !inFlight.has(job.path)) void runJob(job.path);
  }
}

createServer((_request, response) => response.writeHead(204).end()).listen(8090, "127.0.0.1");
console.info(`[worker] Scheduling ${jobs.length} jobs in UTC`);
tick();
setInterval(tick, 5_000);
