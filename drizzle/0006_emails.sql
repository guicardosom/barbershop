CREATE TYPE "public"."email_kind" AS ENUM('confirmation', 'reminder', 'rescheduled', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."email_status" AS ENUM('pending', 'sent', 'failed', 'skipped');--> statement-breakpoint
CREATE TABLE "emails" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"appointment_id" uuid NOT NULL,
	"kind" "email_kind" NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"status" "email_status" DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"claimed_until" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "emails_attempts_not_negative" CHECK ("emails"."attempts" >= 0)
);
--> statement-breakpoint
ALTER TABLE "emails" ADD CONSTRAINT "emails_appointment_id_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "emails_one_reminder_key" ON "emails" USING btree ("appointment_id","starts_at") WHERE "emails"."kind" = 'reminder';--> statement-breakpoint
CREATE INDEX "emails_appointment_idx" ON "emails" USING btree ("appointment_id");--> statement-breakpoint
CREATE INDEX "emails_pending_idx" ON "emails" USING btree ("created_at") WHERE "emails"."status" = 'pending';--> statement-breakpoint
-- Hand-added: the app queues emails, claims them and records the outcome, and
-- cancel and reschedule update the appointment (which also needs UPDATE to lock
-- its row). See src/db/app-role.db.test.ts.
GRANT SELECT, INSERT, UPDATE ON "emails" TO "barbershop_app";--> statement-breakpoint
GRANT UPDATE ON "appointments" TO "barbershop_app";
