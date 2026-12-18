-- Keep 0000–0006 and their journal timestamps intact. Databases already at
-- 0006 still need to apply the previously unjournaled changes below.
CREATE TABLE IF NOT EXISTS "platform_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"setting_key" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"value_bps" integer NOT NULL,
	"notes" text,
	"updated_by" uuid,
	"updated_by_email" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.platform_settings'::regclass
      AND conname = 'platform_settings_updated_by_users_id_fk'
  ) THEN
    ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_updated_by_users_id_fk"
      FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;
  END IF;
END;
$$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "platform_settings_key_version_key" ON "platform_settings" USING btree ("setting_key","version");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "platform_settings_active_key" ON "platform_settings" USING btree ("setting_key") WHERE "platform_settings"."is_active";--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_platform_settings_created_at" ON "platform_settings" USING btree ("created_at");--> statement-breakpoint
DROP INDEX IF EXISTS public.idx_platform_settings_key_created_at;--> statement-breakpoint
-- Seed the values that were previously hardcoded, so behaviour is unchanged
-- until an admin publishes a new one. 100 bps = 1.00%, matching both the old
-- `principal * 0.01` in the repay route and DEFAULT_PLATFORM_FEE_BPS in
-- contracts/lending/src/lib.rs.
INSERT INTO "platform_settings"
	("setting_key", "version", "is_active", "value_bps", "notes", "updated_by_email")
VALUES
	(
		'platform_fee_bps', 1, true, 100,
		'Initial value migrated from the hardcoded 1% platform fee (issue #324)',
		'system@trustlend.org'
	)
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- A Stellar payment can back at most one repayment, including concurrent retries.
CREATE UNIQUE INDEX IF NOT EXISTS "idx_loan_repayments_tx_ref"
  ON "loan_repayments" ("tx_ref")
  WHERE "tx_ref" IS NOT NULL;
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "cron_execution_logs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "job_name" text NOT NULL,
  "status" text DEFAULT 'running' NOT NULL,
  "started_at" timestamp with time zone DEFAULT now() NOT NULL,
  "completed_at" timestamp with time zone,
  "duration_ms" integer,
  "processed_count" integer DEFAULT 0 NOT NULL,
  "success_count" integer DEFAULT 0 NOT NULL,
  "failure_count" integer DEFAULT 0 NOT NULL,
  "aborted" boolean DEFAULT false NOT NULL,
  "abort_reason" text,
  "error" text,
  "metadata" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "cron_alerts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "log_id" uuid,
  "job_name" text NOT NULL,
  "level" text DEFAULT 'error' NOT NULL,
  "message" text NOT NULL,
  "details" jsonb,
  "resolved" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.cron_alerts'::regclass
      AND conname = 'cron_alerts_log_id_cron_execution_logs_id_fk'
  ) THEN
    ALTER TABLE "cron_alerts" ADD CONSTRAINT "cron_alerts_log_id_cron_execution_logs_id_fk"
      FOREIGN KEY ("log_id") REFERENCES "public"."cron_execution_logs"("id") ON DELETE CASCADE;
  END IF;
END;
$$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_cron_logs_job_started_at" ON "cron_execution_logs" ("job_name", "started_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_cron_logs_status" ON "cron_execution_logs" ("status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_cron_alerts_job_created" ON "cron_alerts" ("job_name", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_cron_alerts_resolved" ON "cron_alerts" ("resolved");
