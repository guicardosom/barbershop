ALTER TABLE "appointments" ADD COLUMN "submission_hash" text;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_submission_hash_key" UNIQUE("submission_hash");--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_submission_hash_format" CHECK ("appointments"."submission_hash" IS NULL OR "appointments"."submission_hash" ~ '^[0-9a-f]{64}$');