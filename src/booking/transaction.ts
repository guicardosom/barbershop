// What the transactions that book, move or cancel an appointment share: retrying
// a deadlock, and keeping personal data out of errors. Nothing here logs.
import { DrizzleQueryError } from "drizzle-orm/errors";
import { PG, pgErrorInfo } from "../db/pg-error";

// Deadlocks should not happen when each transaction locks one barber row
// first, but Postgres can still report one (for example against a step 7 path
// that locks in another order), and a retry usually succeeds.
const DEADLOCK_BACKOFF_MS = [50, 100, 200];

export type Sleep = (ms: number) => Promise<void>;

const defaultSleep: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Runs `work` (one whole transaction) again after a deadlock, a few times. */
export async function retryDeadlock<T>(work: () => Promise<T>, sleep: Sleep = defaultSleep): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await work();
    } catch (error) {
      if (pgErrorInfo(error).code !== PG.DEADLOCK_DETECTED || attempt >= DEADLOCK_BACKOFF_MS.length) {
        throw error;
      }
      await sleep(DEADLOCK_BACKOFF_MS[attempt] + Math.floor(Math.random() * 25));
    }
  }
}

// Drizzle's message lists the query parameters, and Postgres' detail can quote
// row values: both hold personal data, so a database error leaves the booking
// code as a plain error with only the Postgres code (docs/decisions.md, D-50).
// Other errors (bugs in our own code) pass through unchanged.
export function safeError(what: string, error: unknown): unknown {
  const { code } = pgErrorInfo(error);
  if (code || error instanceof DrizzleQueryError) {
    return new Error(`${what} failed${code ? ` (Postgres ${code})` : ""}`);
  }
  return error;
}
