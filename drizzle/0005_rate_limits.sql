CREATE TABLE "rate_limits" (
	"scope" text NOT NULL,
	"key_hash" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "rate_limits_scope_key_hash_window_start_pk" PRIMARY KEY("scope","key_hash","window_start"),
	CONSTRAINT "rate_limits_key_hash_format" CHECK ("rate_limits"."key_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "rate_limits_count_positive" CHECK ("rate_limits"."count" > 0)
);
--> statement-breakpoint
CREATE INDEX "rate_limits_window_start_idx" ON "rate_limits" USING btree ("window_start");--> statement-breakpoint
-- Hand-added: the app counts attempts with INSERT ... ON CONFLICT DO UPDATE and
-- deletes old windows, so it needs all four. Nothing else (see src/db/app-role.db.test.ts).
GRANT SELECT, INSERT, UPDATE, DELETE ON "rate_limits" TO "barbershop_app";
