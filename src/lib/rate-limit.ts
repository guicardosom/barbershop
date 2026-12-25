// Fixed-window rate limits kept in PostgreSQL, because serverless instances
// share no memory (docs/decisions.md, D-45). Each attempt is
// one upsert on (scope, client hash, window). A fixed window lets a client
// spend its limit at the end of one window and again at the start of the next,
// so the real ceiling is up to twice the limit over a short stretch. That is
// fine for stopping scripts; it is not a billing meter.
import { lt, sql } from "drizzle-orm";
import { rateLimits } from "../db/schema";
import type { Db } from "../booking/queries";

/** The limits from docs/decisions.md (D-45). */
export const LIMITS = {
  booking: { limit: 5, windowSeconds: 10 * 60 },
  slots: { limit: 60, windowSeconds: 60 },
  /** Cancel and reschedule attempts from the manage page. */
  manage: { limit: 10, windowSeconds: 10 * 60 },
  /** Staff sign-in attempts. */
  login: { limit: 10, windowSeconds: 10 * 60 },
  /** Staff password changes, which also check the current password. */
  password: { limit: 10, windowSeconds: 10 * 60 },
} as const;

export type RateLimitResult = { allowed: true } | { allowed: false; retryAfterSeconds: number };

type Options = {
  db: Db;
  now: Date;
  scope: keyof typeof LIMITS;
  /** The keyed hash from clientKeyHash. */
  keyHash: string;
  /** Delete windows older than a day in the same call. */
  prune?: boolean;
};

const DAY_MS = 24 * 60 * 60 * 1000;

export async function hitRateLimit({ db, now, scope, keyHash, prune }: Options): Promise<RateLimitResult> {
  const { limit, windowSeconds } = LIMITS[scope];
  const windowMs = windowSeconds * 1000;
  const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs);

  const [row] = await db
    .insert(rateLimits)
    .values({ scope, keyHash, windowStart, count: 1 })
    .onConflictDoUpdate({
      target: [rateLimits.scope, rateLimits.keyHash, rateLimits.windowStart],
      set: { count: sql`${rateLimits.count} + 1` },
    })
    .returning({ count: rateLimits.count });

  if (prune) {
    await db.delete(rateLimits).where(lt(rateLimits.windowStart, new Date(now.getTime() - DAY_MS)));
  }

  if (row.count <= limit) return { allowed: true };
  const retryAfterSeconds = Math.max(1, Math.ceil((windowStart.getTime() + windowMs - now.getTime()) / 1000));
  return { allowed: false, retryAfterSeconds };
}
