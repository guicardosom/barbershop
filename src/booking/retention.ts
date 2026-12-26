// Customers' details are kept only a short while after the visit
// (docs/decisions.md, D-103). The daily job runs this. The visits stay, with no
// one's name, email or phone on them. Nothing here logs.
import { and, inArray, isNotNull, lt, max, ne } from "drizzle-orm";
import { appointments, customers } from "../db/schema";
import { RETENTION_DAYS } from "../lib/shop";
import type { Db } from "./queries";

/** What an erased online booking's name reads as. */
export const DELETED_NAME = "Deleted customer";

/**
 * Erases the details of every visit that ended more than RETENTION_DAYS ago,
 * whatever became of it. Safe to run twice. Returns how many of each it erased.
 */
export async function eraseOldDetails(db: Db, now: Date): Promise<{ customers: number; walkIns: number }> {
  const cutoff = new Date(now.getTime() - RETENTION_DAYS * 86_400_000);

  // There is one customer row per booking (D-33). Grouped all the same, so a
  // row with a later visit would be kept.
  const old = db
    .select({ id: appointments.customerId })
    .from(appointments)
    .where(isNotNull(appointments.customerId))
    .groupBy(appointments.customerId)
    .having(lt(max(appointments.endsAt), cutoff));
  const erased = await db
    .update(customers)
    .set({ name: DELETED_NAME, email: "", phone: null })
    .where(and(ne(customers.email, ""), inArray(customers.id, old)))
    .returning({ id: customers.id });

  const walkIns = await db
    .update(appointments)
    .set({ walkInName: null })
    .where(and(isNotNull(appointments.walkInName), lt(appointments.endsAt, cutoff)))
    .returning({ id: appointments.id });

  return { customers: erased.length, walkIns: walkIns.length };
}
