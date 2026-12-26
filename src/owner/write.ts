// What the owner's writes share. Nothing here logs.
import { sql } from "drizzle-orm";
import type { Tx } from "../booking/queries";
import { retryDeadlock, safeError } from "../booking/transaction";
import type { StaffDeps } from "../booking/time-off";

export type Refusal = { ok: false; reason: "invalid_input" | "forbidden" | "not_found" };

/** One transaction, retried after a deadlock, with no personal data in its errors. */
export async function inTransaction<T>(what: string, deps: StaffDeps, work: (tx: Tx) => Promise<T>) {
  try {
    return await retryDeadlock(() => deps.db.transaction(work), deps.sleep);
  } catch (error) {
    throw safeError(what, error);
  }
}

/** Held to the end of the transaction, so two saves cannot both take one name. */
export async function lockNames(tx: Tx, table: "services" | "barbers") {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`owner-names:${table}`}))`);
}
