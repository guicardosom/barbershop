ALTER TABLE "emails" ADD COLUMN "previous_starts_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "emails" ADD COLUMN "previous_barber_id" uuid;--> statement-breakpoint
ALTER TABLE "emails" ADD CONSTRAINT "emails_previous_barber_id_barbers_id_fk" FOREIGN KEY ("previous_barber_id") REFERENCES "public"."barbers"("id") ON DELETE restrict ON UPDATE no action;