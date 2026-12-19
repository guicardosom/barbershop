-- Hand-written: the permissions the app has at runtime. "barbershop_app" cannot
-- log in; `pnpm db:app-login` creates the login that belongs to it, so no
-- password is ever committed. Migrations keep using the owner role.
-- Roles belong to the whole server, not to one schema, so it may already exist.
DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'barbershop_app') THEN
		CREATE ROLE "barbershop_app" NOLOGIN;
	END IF;
END
$$;--> statement-breakpoint
GRANT USAGE ON SCHEMA "public" TO "barbershop_app";--> statement-breakpoint
-- Table by table, only what the code uses today (the seed script and step 3).
-- A later migration grants more when a feature needs it, and every new table
-- needs its own grant here and in src/db/app-role.db.test.ts.
GRANT SELECT, INSERT, UPDATE ON "services", "barbers", "working_hours" TO "barbershop_app";--> statement-breakpoint
GRANT SELECT, INSERT ON "barber_services", "customers", "appointments" TO "barbershop_app";--> statement-breakpoint
GRANT SELECT ON "time_off" TO "barbershop_app";
