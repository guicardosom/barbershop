-- Hand-written: Drizzle cannot generate exclusion constraints.
-- F4: a barber can never have two overlapping appointments, even when two
-- requests arrive at the same moment. Cancelled appointments are ignored, so
-- their slot reopens. '[)' makes ranges half-open: 10:00-10:30 and
-- 10:30-11:00 do not overlap.
-- btree_gist lets a GiST index compare barber_id (uuid) with =.
CREATE EXTENSION IF NOT EXISTS btree_gist;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_no_overlap" EXCLUDE USING gist (
	"barber_id" WITH =,
	tstzrange("starts_at", "ends_at", '[)') WITH &&
) WHERE ("status" <> 'cancelled');
