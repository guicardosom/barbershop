// Runs a sign-in or a password change while holding that person's login row, in
// one transaction. A reset or deletion changes the same row, so it waits for
// them and they for it: no session made with an old password outlives a reset,
// a password change cannot overwrite one, and a change that fails half-way is
// rolled back whole (docs/decisions.md, D-92).
import { and, eq, type SQL } from "drizzle-orm";
import type { Db } from "../booking/queries";
import { account, user } from "../db/schema";
import type { Auth } from "./auth";

export type LockedDeps = {
  db: Db;
  /** Better Auth on the given connection. */
  authOn: (db: Db) => Auth;
};

export function withLockedLogin<T>(
  deps: LockedDeps,
  whose: SQL,
  /** "share" to read the password, "update" to change it. */
  strength: "share" | "update",
  work: (auth: Auth) => Promise<T>,
): Promise<T> {
  return deps.db.transaction(async (tx) => {
    await tx
      .select({ id: account.id })
      .from(account)
      .innerJoin(user, eq(user.id, account.userId))
      .where(and(eq(account.providerId, "credential"), whose))
      .for(strength, { of: account });
    return work(deps.authOn(tx as unknown as Db));
  });
}
