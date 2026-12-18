import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { commandValkey, isValkeyConfigured } from "@/lib/services/valkey";
import { requestS3 } from "@/lib/storage/s3";

export const dynamic = "force-dynamic";

async function checkStorage() {
  if (!process.env.S3_ENDPOINT) return;
  const response = await requestS3("HEAD");
  if (!response.ok) throw new Error("Document bucket unavailable");
}

export async function GET() {
  try {
    const db = getDb();
    if (!db) throw new Error("Database unavailable");
    const [, cache] = await Promise.all([
      db.execute(sql`select 1 from public.cron_execution_logs limit 1`),
      isValkeyConfigured() ? commandValkey("PING") : "PONG",
      checkStorage(),
    ]);
    if (cache !== "PONG") throw new Error("Cache unavailable");
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
