ALTER TABLE "appointments" ADD COLUMN "submission_id" uuid;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_submission_id_key" UNIQUE("submission_id");