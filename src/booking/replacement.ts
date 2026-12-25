// Who can take an appointment whose barber will be away, at the same time
// (docs/decisions.md, D-95). Used by approval, the manage page and the owner's
// move. Read only: nothing is held, so the move checks again under a lock.
import { inArray } from "drizzle-orm";
import { barbers } from "../db/schema";
import { rankBarbers } from "./assign";
import { isSlotFree, shopDay } from "./availability";
import { barberDay, barberLoads, type Db, type Tx } from "./queries";

export type AffectedSlot = {
  id: string;
  barberId: string;
  serviceId: string;
  startsAt: Date;
  endsAt: Date;
};

export type Replacement = { id: string; name: string };

/**
 * The other active barbers who do the service and are free for exactly this
 * time, the one to offer first. The booking window does not apply: the time was
 * booked already.
 */
export async function findReplacements(
  db: Db | Tx,
  appointment: AffectedSlot,
  now: Date,
): Promise<Replacement[]> {
  const day = shopDay(appointment.startsAt);
  const loads = await barberLoads(db, appointment.serviceId, day, appointment.id);
  const free: string[] = [];
  // One after another: a transaction is one connection.
  for (const barberId of rankBarbers(loads.filter((b) => b.id !== appointment.barberId))) {
    const busy = await barberDay(db, barberId, day, appointment.id);
    const slot = {
      startsAt: appointment.startsAt,
      durationMinutes: Math.round((appointment.endsAt.getTime() - appointment.startsAt.getTime()) / 60_000),
      now,
      enforceWindow: false,
    };
    if (isSlotFree({ ...busy, ...slot })) free.push(barberId);
  }
  if (free.length === 0) return [];
  const names = await db
    .select({ id: barbers.id, name: barbers.name })
    .from(barbers)
    .where(inArray(barbers.id, free));
  return free.map((id) => names.find((b) => b.id === id)!);
}
