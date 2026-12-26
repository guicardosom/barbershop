-- Hand-written: what owner management (step 8) writes that the app could not
-- before. Anonymizing a customer updates their row. A barber's services and
-- weekly hours are replaced, so their old rows are deleted. Services and
-- barbers are still only deactivated, never deleted.
GRANT UPDATE ON "customers" TO "barbershop_app";--> statement-breakpoint
GRANT DELETE ON "barber_services", "working_hours" TO "barbershop_app";
