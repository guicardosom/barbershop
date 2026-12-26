// What deleting a barber's login would do, for the screen that asks first.
// Changes nothing.
import { eq } from "drizzle-orm";
import { upcomingAppointments, type UpcomingAppointment } from "../auth/accounts";
import type { Affected } from "../booking/needs-barber";
import type { Db } from "../booking/queries";
import { barbers } from "../db/schema";
import { previewRemoval } from "./barbers";

export type DeletePreview = {
  /** Everything still booked with them, walk-ins too. */
  upcoming: UpcomingAppointment[];
  /** Those whose customers would be emailed now. */
  offers: Affected[];
};

export async function previewDelete(db: Db, userId: string, now: Date): Promise<DeletePreview | undefined> {
  const [barber] = await db.select({ id: barbers.id }).from(barbers).where(eq(barbers.userId, userId));
  if (!barber) return undefined;
  return {
    upcoming: await upcomingAppointments(db, barber.id, now),
    offers: await previewRemoval(db, barber.id, now),
  };
}
