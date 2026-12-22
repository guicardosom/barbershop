// Creates an online booking (F2, F3, F4). Works with the app's limited
// database role: it reads, inserts, and locks barber rows (UPDATE grant).
//
// Per candidate barber, one transaction:
//   lock the barber's row -> look for this submission -> load the barber's day
//   -> check the slot with the same rules as the slot list -> insert the
//   customer and the appointment, with the manage token hash, and queue the
//   confirmation email.
// The exclusion constraint still guards the insert, so even a path that
// forgot the lock could not double-book. The lock is what makes time off safe.
//
// Nothing here logs. Errors that escape carry only a Postgres code, never
// the query parameters, which hold the customer's name and email.
import { randomUUID } from "node:crypto";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { PG, pgErrorInfo } from "../db/pg-error";
import { appointments, customers } from "../db/schema";
import { queueEmail } from "../email/queue";
import { rankBarbers } from "./assign";
import { isSlotFree, shopDay } from "./availability";
import { bookingInput, type BookingInput } from "./input";
import { manageToken, manageTokenHash, submissionHash } from "./manage-token";
import {
  barberDay,
  barberLoads,
  barberOffersService,
  findBySubmission,
  getActiveService,
  lockBarber,
  type Db,
} from "./queries";

export type Booking = {
  appointmentId: string;
  barberId: string;
  startsAt: Date;
  endsAt: Date;
  /** For the private link. Never log it. */
  manageToken: string;
  /** True when this submission had already booked: the first booking is returned. */
  repeated: boolean;
  /**
   * For a repeat: whether this request asks for what was booked the first time
   * (same service, time, barber and customer). False means the customer changed
   * something after an answer was lost, and the screen must say so. A new
   * booking is always true.
   */
  matchesRequest: boolean;
};

export type BookingResult =
  | ({ ok: true } & Booking)
  | {
      ok: false;
      reason:
        | "invalid_input"
        | "unknown_service"
        | "unknown_barber"
        /** Never a slot: outside working hours, off the quarter hour, or outside the booking window. */
        | "time_not_offered"
        /** A real slot, but busy now: another booking, new time off, or a deadlock. */
        | "slot_taken";
    };

export type BookingDeps = {
  db: Db;
  /** Injected so tests control the booking window. */
  now: () => Date;
  secret: Buffer;
  sleep?: (ms: number) => Promise<void>;
  /** A new booking's confirmation was queued (after the commit), to be sent. */
  onEmailQueued?: (emailId: string) => void;
  /** Tests only: runs inside the transaction, right after the lock. */
  afterLock?: (barberId: string) => Promise<void>;
};

const SUBMISSION_KEY = "appointments_submission_hash_key";

// Deadlocks should not happen when each transaction locks one barber row
// first, but Postgres can still report one (for example against a step 7 path
// that locks in another order), and a retry usually succeeds.
const DEADLOCK_BACKOFF_MS = [50, 100, 200];

// Rule when it still deadlocks after the retries (docs/plan.md, step 3.4):
// treat it like an overlap and answer "slot just taken" (or, with "any
// barber", move on to the next barber). The transaction rolled back, so
// nothing was saved, and the customer can simply pick a time again. A
// different "try again later" error would ask them to do the same thing with
// a less clear message, and step 4 has a path for "slot just taken" already.

type Attempt =
  | { kind: "booked"; booking: Booking; emailId: string }
  | { kind: "repeat" }
  /** The slot exists for this barber but is busy. */
  | { kind: "busy" }
  /** This barber does not offer this time at all, even on an empty day. */
  | { kind: "not_offered" };

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function createBooking(raw: unknown, deps: BookingDeps): Promise<BookingResult> {
  try {
    return await book(raw, deps);
  } catch (error) {
    throw safeError(error);
  }
}

// Drizzle's message lists the query parameters, and Postgres' detail can quote
// row values: both hold personal data, so any database error leaves
// createBooking as a plain error with only the Postgres code. Other errors
// (bugs in our own code) pass through unchanged.
function safeError(error: unknown): unknown {
  const { code } = pgErrorInfo(error);
  if (code || error instanceof DrizzleQueryError) {
    return new Error(`Booking failed${code ? ` (Postgres ${code})` : ""}`);
  }
  return error;
}

async function book(raw: unknown, deps: BookingDeps): Promise<BookingResult> {
  const parsed = bookingInput.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  const input = parsed.data;
  const { db } = deps;

  const earlier = await repeatOf(deps, input);
  if (earlier) return earlier;

  const service = await getActiveService(db, input.serviceId);
  if (!service) return { ok: false, reason: "unknown_service" };

  const day = shopDay(input.startsAt);
  let candidates: string[];
  if (input.barberId === "any") {
    candidates = rankBarbers(await barberLoads(db, service.id, day));
  } else {
    if (!(await barberOffersService(db, input.barberId, service.id))) {
      return { ok: false, reason: "unknown_barber" };
    }
    candidates = [input.barberId];
  }

  const now = deps.now();
  let offered = false;
  for (const barberId of candidates) {
    const attempt = await tryBarber(deps, { input, service, day, now, barberId });
    if (attempt.kind === "booked") {
      deps.onEmailQueued?.(attempt.emailId);
      return { ok: true, ...attempt.booking };
    }
    if (attempt.kind !== "not_offered") offered = true;
    // A busy slot may be busy with this very submission (a double tap that
    // got there first), so look before moving on or answering "slot taken".
    const first = await repeatOf(deps, input);
    if (first) return first;
  }
  // "Slot taken" only if some barber had this slot; with "any barber", the
  // time is not offered when no barber works then.
  return { ok: false, reason: offered ? "slot_taken" : "time_not_offered" };
}

async function tryBarber(
  deps: BookingDeps,
  args: {
    input: BookingInput;
    service: { id: string; durationMinutes: number; priceCents: number };
    day: { start: Date; end: Date };
    now: Date;
    barberId: string;
  },
): Promise<Attempt> {
  const { input, service, day, now, barberId } = args;
  const sleep = deps.sleep ?? defaultSleep;
  const endsAt = new Date(input.startsAt.getTime() + service.durationMinutes * 60_000);

  for (let attempt = 0; ; attempt++) {
    try {
      return await deps.db.transaction(async (tx): Promise<Attempt> => {
        // Deactivated, or stopped offering the service, since the first check.
        if (!(await lockBarber(tx, barberId, service.id))) return { kind: "not_offered" };
        await deps.afterLock?.(barberId);
        if (await findBySubmission(tx, input.submissionId)) return { kind: "repeat" };

        const busy = await barberDay(tx, barberId, day);
        const slot = { durationMinutes: service.durationMinutes, now, startsAt: input.startsAt };
        if (!isSlotFree({ ...busy, ...slot })) {
          // Would it be a slot on an empty day? If not, it never was one.
          const exists = isSlotFree({ hours: busy.hours, timeOff: [], appointments: [], ...slot });
          return { kind: exists ? "busy" : "not_offered" };
        }

        // The id is made here, not by the database, because the token is
        // derived from it and its hash goes in the same insert.
        const id = randomUUID();
        const token = manageToken(id, deps.secret);
        const [customer] = await tx
          .insert(customers)
          .values({ name: input.name, email: input.email, phone: input.phone ?? null })
          .returning({ id: customers.id });
        await tx.insert(appointments).values({
          id,
          barberId,
          serviceId: service.id,
          customerId: customer.id,
          source: "online",
          startsAt: input.startsAt,
          endsAt,
          priceCents: service.priceCents,
          manageTokenHash: manageTokenHash(token),
          submissionHash: submissionHash(input.submissionId),
        });
        // In this transaction, so a booking cannot exist without its email.
        const emailId = await queueEmail(tx, {
          appointmentId: id,
          kind: "confirmation",
          startsAt: input.startsAt,
        });
        return {
          kind: "booked",
          emailId,
          booking: {
            appointmentId: id,
            barberId,
            startsAt: input.startsAt,
            endsAt,
            manageToken: token,
            repeated: false,
            matchesRequest: true,
          },
        };
      });
    } catch (error) {
      const { code, constraint } = pgErrorInfo(error);
      if (code === PG.DEADLOCK_DETECTED && attempt < DEADLOCK_BACKOFF_MS.length) {
        await sleep(DEADLOCK_BACKOFF_MS[attempt] + Math.floor(Math.random() * 25));
        continue;
      }
      if (code === PG.DEADLOCK_DETECTED || code === PG.EXCLUSION_VIOLATION) return { kind: "busy" };
      if (code === PG.UNIQUE_VIOLATION && constraint === SUBMISSION_KEY) return { kind: "repeat" };
      throw error; // made safe by createBooking
    }
  }
}

async function repeatOf(deps: BookingDeps, input: BookingInput): Promise<BookingResult | undefined> {
  const first = await findBySubmission(deps.db, input.submissionId);
  if (!first) return undefined;
  const sameText = (a: string | null | undefined, b: string | null | undefined) => (a ?? "") === (b ?? "");
  const matchesRequest =
    first.serviceId === input.serviceId &&
    first.startsAt.getTime() === input.startsAt.getTime() &&
    (input.barberId === "any" || first.barberId === input.barberId) &&
    sameText(first.customerName, input.name) &&
    (first.customerEmail ?? "").toLowerCase() === input.email.toLowerCase() &&
    sameText(first.customerPhone, input.phone);
  return {
    ok: true,
    appointmentId: first.id,
    barberId: first.barberId,
    startsAt: first.startsAt,
    endsAt: first.endsAt,
    manageToken: manageToken(first.id, deps.secret),
    repeated: true,
    matchesRequest,
  };
}
