// Server-side check of a Cloudflare Turnstile token
// (https://developers.cloudflare.com/turnstile/get-started/server-side-validation/).
// A token lasts 300 seconds and is meant to be checked once, so the form asks
// for a new one after every attempt. The check fails closed: anything other
// than Cloudflare saying "success" means no booking.
//
// The visitor's address is not sent (`remoteip` is optional): Cloudflare already
// saw it, and it keeps personal data out of this request. The response's
// `hostname` is not compared either: the widget only renders on the hostnames
// listed for its site key, and Preview URLs change with every branch.
import { z } from "zod";

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const MAX_TOKEN_LENGTH = 2048; // Cloudflare's documented maximum
const TIMEOUT_MS = 5_000;

// Cloudflare's published test keys (1x..AA, 2x..AB, 3x..FF and so on): "1x", "2x"
// or "3x", a long run of zeros, two capital letters. Real keys start with "0x4".
const TEST_KEY = /^[123]x0{15,}[A-Z]{2}$/;

export type TurnstileOutcome =
  /** Cloudflare accepted the token. */
  | "passed"
  /** Cloudflare refused it: missing, wrong, expired or already used. The customer can try again. */
  | "rejected"
  /** Cloudflare could not be asked or answered with a fault. Nothing is booked. */
  | "unavailable"
  /** The keys are wrong for this environment. Nothing is booked, and the server logs it. */
  | "misconfigured";

type Env = Record<string, string | undefined>;

/**
 * Cloudflare's test keys accept a dummy token, so on the real site they would
 * let any script through. In production, a test secret (or site key) refuses
 * every booking instead.
 */
export function usesTestKeyInProduction(env: Env): boolean {
  if (env.VERCEL_ENV !== "production") return false;
  const secret = env.TURNSTILE_SECRET_KEY?.trim() ?? "";
  const siteKey = env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ?? "";
  return TEST_KEY.test(secret) || TEST_KEY.test(siteKey);
}

const answer = z.object({
  success: z.boolean(),
  "error-codes": z.array(z.string()).optional(),
});

export async function verifyTurnstile(
  token: unknown,
  deps: { env?: Env; fetch?: typeof fetch } = {},
): Promise<TurnstileOutcome> {
  const env = deps.env ?? process.env;
  const doFetch = deps.fetch ?? fetch;

  if (usesTestKeyInProduction(env)) return "misconfigured";
  const secret = env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) return "misconfigured";

  if (typeof token !== "string" || token.length === 0 || token.length > MAX_TOKEN_LENGTH) {
    return "rejected";
  }

  let response: Response;
  try {
    response = await doFetch(SITEVERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ secret, response: token }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    return "unavailable";
  }
  if (!response.ok) return "unavailable";

  let parsed;
  try {
    parsed = answer.safeParse(await response.json());
  } catch {
    return "unavailable";
  }
  if (!parsed.success) return "unavailable";
  if (parsed.data.success) return "passed";

  const codes = parsed.data["error-codes"] ?? [];
  if (codes.includes("missing-input-secret") || codes.includes("invalid-input-secret")) {
    return "misconfigured";
  }
  if (codes.includes("internal-error")) return "unavailable";
  return "rejected";
}
