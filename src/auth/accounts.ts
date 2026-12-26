// Staff accounts: the only places a login is created, reset or removed. The
// owner manages barber accounts in the app; the owner's own account is made by
// `pnpm staff:owner` with the database owner's connection (a trigger refuses it
// to the app). Passwords are generated here, returned once, and only their hash
// is stored.
//
// The script runs this file with Node's built-in TypeScript support, so imports
// keep their .ts extension.
import { randomInt, randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { and, asc, eq, gt } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { PG, pgErrorInfo } from "../db/pg-error.ts";
import * as schema from "../db/schema.ts";

const { account, appointments, barbers, customers, services, session, user } = schema;

type Db = NodePgDatabase<typeof schema>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

// No 0, O, 1, l or I: the password is often read out or copied by hand.
const PASSWORD_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

/** "Kq7t-Mw4z-Rb9x-Hv2n": 16 random characters (about 93 bits) in groups. */
export function generatePassword(): string {
  const group = () =>
    Array.from({ length: 4 }, () => PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)]).join("");
  return [group(), group(), group(), group()].join("-");
}

// Drizzle's message lists the query parameters (email, password hash), so a
// database error leaves here with only the Postgres code (as D-50 does).
async function withoutDetails<T>(what: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    const { code } = pgErrorInfo(error);
    throw new Error(`${what} failed${code ? ` (Postgres ${code})` : ""}`);
  }
}

function isEmailTaken(error: unknown): boolean {
  const { code, constraint } = pgErrorInfo(error);
  return code === PG.UNIQUE_VIOLATION && constraint === "user_email_key";
}

async function insertLogin(
  tx: Tx,
  login: { email: string; name: string; role: "owner" | "barber"; passwordHash: string },
) {
  const userId = randomUUID();
  await tx.insert(user).values({ id: userId, name: login.name, email: login.email.trim().toLowerCase(), role: login.role });
  await tx.insert(account).values({
    id: randomUUID(),
    userId,
    accountId: userId,
    providerId: "credential",
    password: login.passwordHash,
  });
  return userId;
}

/** The barber row, locked until the transaction ends. */
async function lockBarberRow(tx: Tx, barberId: string) {
  const [row] = await tx
    .select({ id: barbers.id, name: barbers.name, userId: barbers.userId })
    .from(barbers)
    .where(eq(barbers.id, barberId))
    .for("update");
  return row;
}

export type CreateResult =
  | { status: "created"; userId: string; password: string }
  | { status: "barber_unavailable" }
  | { status: "email_taken" };

/**
 * A login for a barber who has none. It also makes a hidden barber bookable
 * again. The email must already be validated.
 */
export async function createBarberAccount(db: Db, input: { barberId: string; email: string }): Promise<CreateResult> {
  const password = generatePassword();
  const passwordHash = await hashPassword(password);
  try {
    return await db.transaction(async (tx): Promise<CreateResult> => {
      const barber = await lockBarberRow(tx, input.barberId);
      if (!barber || barber.userId) return { status: "barber_unavailable" };
      const userId = await insertLogin(tx, { email: input.email, name: barber.name, role: "barber", passwordHash });
      await tx.update(barbers).set({ userId, active: true }).where(eq(barbers.id, barber.id));
      return { status: "created", userId, password };
    });
  } catch (error) {
    if (isEmailTaken(error)) return { status: "email_taken" };
    return withoutDetails("Creating the account", () => Promise.reject(error));
  }
}

/** False if there is no login to change, for example one deleted a moment ago. */
async function setPassword(tx: Tx, userId: string, passwordHash: string) {
  // First, so a sign-in in progress has finished before its session is removed.
  const changed = await tx
    .update(account)
    .set({ password: passwordHash, updatedAt: new Date() })
    .where(and(eq(account.userId, userId), eq(account.providerId, "credential")))
    .returning({ id: account.id });
  await tx.delete(session).where(eq(session.userId, userId));
  return changed.length > 0;
}

export type ResetResult = { status: "reset"; password: string } | { status: "not_found" };

/** A new password for a barber, who is signed out. Never for the owner. */
export async function resetBarberPassword(db: Db, userId: string): Promise<ResetResult> {
  const password = generatePassword();
  const passwordHash = await hashPassword(password);
  return withoutDetails("Resetting the password", () =>
    db.transaction(async (tx): Promise<ResetResult> => {
      const [found] = await tx
        .select({ id: user.id })
        .from(user)
        .where(and(eq(user.id, userId), eq(user.role, "barber")));
      if (!found) return { status: "not_found" };
      if (!(await setPassword(tx, userId, passwordHash))) return { status: "not_found" };
      return { status: "reset", password };
    }),
  );
}

export type UpcomingAppointment = {
  id: string;
  startsAt: Date;
  endsAt: Date;
  /** The name below is a walk-in's: no phone or email. */
  walkIn: boolean;
  serviceName: string;
  customerName: string | null;
  phone: string | null;
  email: string | null;
};

export type DeleteResult =
  | { status: "deleted"; upcoming: UpcomingAppointment[] }
  | { status: "not_found" };

/** Runs inside the deletion, around the step that hides the barber. */
export type AroundHide = (tx: Tx, barberId: string, hide: () => Promise<void>) => Promise<void>;

/**
 * Removes a barber's login and hides them from online booking. The barber row
 * and its appointments stay (D-35). Returns what is still booked with them.
 * The app calls it through deleteBarberLogin (src/owner/barbers.ts), which
 * offers those customers another barber. That code is passed in rather than
 * imported, so `pnpm staff:owner` does not have to load it.
 */
export async function deleteBarberAccount(
  db: Db,
  userId: string,
  now: Date,
  aroundHide?: AroundHide,
): Promise<DeleteResult> {
  return withoutDetails("Deleting the account", () =>
    db.transaction(async (tx): Promise<DeleteResult> => {
      const [found] = await tx
        .select({ id: user.id })
        .from(user)
        .where(and(eq(user.id, userId), eq(user.role, "barber")));
      if (!found) return { status: "not_found" };

      // The login row first, as everything that changes a login does: waits
      // for a sign-in in progress instead of deadlocking with it.
      await tx.select({ id: account.id }).from(account).where(eq(account.userId, userId)).for("update");

      // Booking locks the barber row too (D-32): a booking at the same moment
      // is either in the list below or refused.
      const [barber] = await tx
        .select({ id: barbers.id })
        .from(barbers)
        .where(eq(barbers.userId, userId))
        .for("update");
      if (barber) {
        const hide = async () => {
          await tx
            .update(barbers)
            .set({ active: false, userId: null, updatedAt: new Date() })
            .where(eq(barbers.id, barber.id));
        };
        await (aroundHide ? aroundHide(tx, barber.id, hide) : hide());
      }

      const upcoming = barber ? await upcomingAppointments(tx, barber.id, now) : [];

      // Sessions and the login go with the user (ON DELETE CASCADE).
      const gone = await tx.delete(user).where(eq(user.id, userId)).returning({ id: user.id });
      // Another deletion got there first, and it has the list.
      if (gone.length === 0) return { status: "not_found" };
      return { status: "deleted", upcoming };
    }),
  );
}

/** What is still booked with a barber, soonest first. */
export async function upcomingAppointments(
  db: Db | Tx,
  barberId: string,
  now: Date,
): Promise<UpcomingAppointment[]> {
  const rows = await db
    .select({
      id: appointments.id,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      source: appointments.source,
      serviceName: services.name,
      walkInName: appointments.walkInName,
      customerName: customers.name,
      phone: customers.phone,
      email: customers.email,
    })
    .from(appointments)
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .leftJoin(customers, eq(customers.id, appointments.customerId))
    .where(
      and(eq(appointments.barberId, barberId), eq(appointments.status, "booked"), gt(appointments.startsAt, now)),
    )
    .orderBy(asc(appointments.startsAt));
  return rows.map(({ walkInName, source, ...a }) => ({
    ...a,
    walkIn: source === "walk_in",
    customerName: a.customerName ?? walkInName,
  }));
}

/** Every barber, with their login if they have one, by name. */
export async function listBarberAccounts(db: Db) {
  return db
    .select({
      barberId: barbers.id,
      name: barbers.name,
      active: barbers.active,
      userId: user.id,
      email: user.email,
      role: user.role,
    })
    .from(barbers)
    .leftJoin(user, eq(user.id, barbers.userId))
    .orderBy(asc(barbers.name));
}

export type OwnerResult = { status: "created" | "reset"; password: string };

/**
 * For `pnpm staff:owner` only: needs the database owner's connection. With
 * `reset`, gives an existing owner a new password and signs them out.
 */
export async function createOwner(
  db: Db,
  input: { email: string; name: string; barberId?: string },
): Promise<OwnerResult> {
  const password = generatePassword();
  const passwordHash = await hashPassword(password);
  return db.transaction(async (tx) => {
    let barberId: string | undefined;
    if (input.barberId) {
      const barber = await lockBarberRow(tx, input.barberId);
      if (!barber) throw new Error("No barber with that id.");
      if (barber.userId) throw new Error("That barber already has a login.");
      barberId = barber.id;
    }
    const userId = await insertLogin(tx, { email: input.email, name: input.name, role: "owner", passwordHash });
    if (barberId) await tx.update(barbers).set({ userId }).where(eq(barbers.id, barberId));
    return { status: "created" as const, password };
  });
}

export async function resetOwnerPassword(db: Db, email: string): Promise<OwnerResult> {
  const password = generatePassword();
  const passwordHash = await hashPassword(password);
  return db.transaction(async (tx) => {
    const [found] = await tx
      .select({ id: user.id })
      .from(user)
      .where(and(eq(user.email, email.trim().toLowerCase()), eq(user.role, "owner")));
    if (!found) throw new Error("No owner account with that email.");
    if (!(await setPassword(tx, found.id, passwordHash))) throw new Error("That account has no password login.");
    return { status: "reset" as const, password };
  });
}
