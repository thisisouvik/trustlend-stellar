import { createServer } from "node:http";
import { Queue, Worker, type Job } from "bullmq";
import { generateMetricsResponse, recordCronMetrics } from "@/lib/monitoring/metrics";
import { connect, jobOptions, queueName } from "@/lib/worker/queue";
import { deliver, keepers } from "@/lib/worker/jobs";
import { withLease } from "@/lib/worker/lease";
import { startCronExecution, completeCronExecution, failCronExecution } from "@/lib/cron/cron-logger";

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("Missing DATABASE_URL");
  const connection = connect();
  const queue = new Queue(queueName, { connection });
  const liquidation = process.env.ENABLE_ONCHAIN_KEEPERS === "true";
  for (const [name, { every }] of Object.entries(keepers)) {
    if (name === "liquidation" && !liquidation) {
      await queue.removeJobScheduler(name);
      continue;
    }
    await queue.upsertJobScheduler(name, { every }, { name, data: {}, opts: jobOptions });
  }

  async function processJob(job: Job) {
    const name = job.name;
    if (name === "liquidation" && !liquidation) return;
    const started = Date.now();
    try {
      if (name === "webhook") {
        await deliver(job.data);
      } else {
        if (!Object.hasOwn(keepers, name)) throw new Error("Unknown keeper");
        const executed = await withLease(connection, name, async (signal) => {
          const log = await startCronExecution(name, { jobId: job.id });
          try {
            signal.throwIfAborted();
            const failures = await keepers[name as keyof typeof keepers].run(signal);
            signal.throwIfAborted();
            if (failures) throw new Error("Batch contained failed items");
            if (log) await completeCronExecution(log, {});
          } catch (error) {
            if (log) await failCronExecution(log, "Worker execution failed");
            throw error;
          }
        });
        if (!executed) return; // coalesce ticks while a prior batch is active
      }
      recordCronMetrics(name, "completed", (Date.now() - started) / 1000);
    } catch (error) {
      recordCronMetrics(name, "failed", (Date.now() - started) / 1000);
      // BullMQ persists errors. Never include endpoints or payloads.
      throw new Error(name + " failed (" + (error instanceof Error ? error.name : "unknown") + ")");
    }
  }

  const worker = new Worker(queueName, processJob, { connection, concurrency: 8 });
  worker.on("error", () => console.error("[worker] queue connection error"));
  worker.on("failed", (job, error) => {
    if (!job) return;
    const exhausted = job.attemptsMade >= (job.opts.attempts ?? 1);
    console.error(JSON.stringify({
      event: exhausted ? "dead-letter" : "retry", job: job.name, id: job.id,
      attempts: job.attemptsMade, reason: error.message,
    }));
  });

  const server = createServer(async (req, res) => {
    if (req.url === "/metrics") {
      const token = process.env.METRICS_BEARER_TOKEN;
      if (!token || req.headers.authorization !== "Bearer " + token) return res.writeHead(401).end();
      try {
        const body = await generateMetricsResponse();
        return res.writeHead(200, { "Content-Type": "text/plain; version=0.0.4" })
          .end(body);
      } catch {
        return res.writeHead(503).end();
      }
    }
    res.writeHead(worker.isRunning() && connection.status === "ready" ? 204 : 503).end();
  });
  server.listen(8090, process.env.WORKER_HOST || "127.0.0.1");

  async function shutdown() {
    server.close();
    await worker.close();
    await queue.close();
    await connection.quit();
    process.exit(0);
  }
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}

main().catch(() => {
  console.error("[worker] Startup failed. Check DATABASE_URL and Valkey configuration.");
  process.exit(1);
});
