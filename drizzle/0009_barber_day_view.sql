CREATE TYPE "public"."time_off_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
ALTER TYPE "public"."email_kind" ADD VALUE 'barber_unavailable';--> statement-breakpoint
ALTER TYPE "public"."email_kind" ADD VALUE 'time_off_request';--> statement-breakpoint
ALTER TABLE "emails" ALTER COLUMN "appointment_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "emails" ADD COLUMN "time_off_id" uuid;--> statement-breakpoint
ALTER TABLE "emails" ADD COLUMN "recipient_user_id" text;--> statement-breakpoint
ALTER TABLE "emails" ADD COLUMN "proposed_barber_id" uuid;--> statement-breakpoint
ALTER TABLE "time_off" ADD COLUMN "status" time_off_status DEFAULT 'approved' NOT NULL;--> statement-breakpoint
ALTER TABLE "emails" ADD CONSTRAINT "emails_time_off_id_time_off_id_fk" FOREIGN KEY ("time_off_id") REFERENCES "public"."time_off"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emails" ADD CONSTRAINT "emails_recipient_user_id_user_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emails" ADD CONSTRAINT "emails_proposed_barber_id_barbers_id_fk" FOREIGN KEY ("proposed_barber_id") REFERENCES "public"."barbers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emails" ADD CONSTRAINT "emails_one_subject" CHECK (("emails"."appointment_id" IS NOT NULL AND "emails"."time_off_id" IS NULL AND "emails"."recipient_user_id" IS NULL)
        OR ("emails"."appointment_id" IS NULL AND "emails"."time_off_id" IS NOT NULL AND "emails"."recipient_user_id" IS NOT NULL));--> statement-breakpoint
-- Hand-added: staff ask for, decide on and withdraw time off.
-- See src/db/app-role.db.test.ts.
GRANT INSERT, UPDATE, DELETE ON "time_off" TO "barbershop_app";--> statement-breakpoint
-- Hand-written, replacing the rule of 0001: a no-show frees its time too, so
-- the barber can take a walk-in in it (docs/decisions.md, D-93).
ALTER TABLE "appointments" DROP CONSTRAINT "appointments_no_overlap";--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_no_overlap" EXCLUDE USING gist (
	"barber_id" WITH =,
	tstzrange("starts_at", "ends_at", '[)') WITH &&
) WHERE ("status" NOT IN ('cancelled', 'no_show'));
