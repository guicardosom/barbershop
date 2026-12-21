// What runs before a booking is attempted: the rate limit, then the bot check.
// Kept apart from "use server" so it can be tested. The rate limit comes first,
// so a script cannot use up Cloudflare checks. Nothing here logs the address,
// the token or anything the customer typed.
import { clientAddress, clientKeyHash, getRateLimitSecret } from "../lib/client-address";
import { hitRateLimit } from "../lib/rate-limit";
import { verifyTurnstile } from "../lib/turnstile";
import type { Db } from "./queries";

export type GuardResult =
  | { ok: true }
  | { ok: false; reason: "rate_limited"; retryAfterSeconds: number }
  | { ok: false; reason: "bot_check_failed" | "error" };

type GuardDeps = {
  db: Db;
  now: Date;
  headers: Pick<Headers, "get">;
  env?: Record<string, string | undefined>;
  fetch?: typeof fetch;
};

export async function guardBooking(raw: unknown, deps: GuardDeps): Promise<GuardResult> {
  const env = deps.env ?? process.env;
  const secret = getRateLimitSecret(env); // throws if missing: no booking without a limit

  const keyHash = clientKeyHash(secret, "booking", clientAddress(deps.headers, env));
  const limit = await hitRateLimit({ db: deps.db, now: deps.now, scope: "booking", keyHash, prune: true });
  if (!limit.allowed) return { ok: false, reason: "rate_limited", retryAfterSeconds: limit.retryAfterSeconds };

  const token =
    typeof raw === "object" && raw !== null && "turnstileToken" in raw
      ? (raw as { turnstileToken: unknown }).turnstileToken
      : undefined;
  const outcome = await verifyTurnstile(token, { env, fetch: deps.fetch });
  switch (outcome) {
    case "passed":
      return { ok: true };
    case "rejected":
      return { ok: false, reason: "bot_check_failed" };
    case "misconfigured":
      console.error("guardBooking: the Turnstile keys are missing or wrong for this environment");
      return { ok: false, reason: "error" };
    case "unavailable":
      console.error("guardBooking: Turnstile could not be reached or answered with a fault");
      return { ok: false, reason: "error" };
  }
}
