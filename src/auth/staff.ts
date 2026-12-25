// Who is signed in and what they may see. Roles are read from the database on
// every call and never taken from the browser (docs/decisions.md).
import { eq } from "drizzle-orm";
import { barbers, user } from "../db/schema";
import type { Db } from "../booking/queries";
import type { Auth } from "./auth";

export type Staff = {
  userId: string;
  name: string;
  email: string;
  role: "owner" | "barber";
  /** The barber row this login belongs to. Always set for a barber. */
  barberId: string | null;
};

/** The signed-in staff member, or null. */
export async function getStaff(deps: { db: Db; auth: Auth }, headers: Headers): Promise<Staff | null> {
  const session = await deps.auth.api.getSession({ headers });
  if (!session) return null;
  const [row] = await deps.db
    .select({ userId: user.id, name: user.name, email: user.email, role: user.role, barberId: barbers.id })
    .from(user)
    .leftJoin(barbers, eq(barbers.userId, user.id))
    .where(eq(user.id, session.user.id));
  if (!row || (row.role === "barber" && !row.barberId)) return null;
  return row;
}

/**
 * Whose schedule this person may see (F8): a barber only their own, the owner
 * anyone's. `requested` is the barber asked for, if any. Null means refused.
 */
export function scheduleBarberId(staff: Staff, requested?: string): string | null {
  if (staff.role === "owner") return requested ?? staff.barberId;
  if (requested !== undefined && requested !== staff.barberId) return null;
  return staff.barberId;
}
