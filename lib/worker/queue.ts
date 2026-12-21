import { Queue } from "bullmq";
import Redis from "ioredis";

export const queueName = "trustlend-keepers";
export const jobOptions = {
  attempts: 4,
  backoff: { type: "exponential", delay: 2000 },
  removeOnComplete: 1000,
  removeOnFail: 2000,
};

export function connect() {
  const options = { maxRetriesPerRequest: null };
  return process.env.REDIS_URL
    ? new Redis(process.env.REDIS_URL, options)
    : new Redis({
        ...options,
        host: process.env.VALKEY_HOST || "127.0.0.1",
        port: Number(process.env.VALKEY_PORT || 6379),
        password: process.env.VALKEY_PASSWORD || undefined,
      });
}

export interface Delivery {
  endpointId: string;
  topic: string;
  platform: string;
  payload: unknown;
}

let producer: Queue<Delivery> | undefined;

export async function enqueueWebhook(data: Delivery, eventId: string) {
  producer ??= new Queue<Delivery>(queueName, { connection: connect() });
  await producer.add("webhook", data, {
    ...jobOptions,
    jobId: ["delivery", data.endpointId, encodeURIComponent(eventId)].join("-"),
    removeOnComplete: { age: 86400, count: 10000 },
  });
}
