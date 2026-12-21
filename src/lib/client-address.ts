// Who is asking, for the rate limits (docs/plan.md, "Security and privacy").
//
// On Vercel the client address is the first value of `x-forwarded-for`. Vercel
// documents that it overwrites this header and does not forward external
// values, "to prevent IP spoofing"
// (https://vercel.com/docs/headers/request-headers). Its docs say that about no
// other header, so no other header is read. Anywhere else (your computer,
// tests, a host we have not checked) the header could be made up by the caller,
// so it is ignored and everyone shares one key. `VERCEL` is set by Vercel at
// runtime when system environment variables are exposed to the project (the
// default; docs/deploy.md).
//
// The address is never stored or logged. What is stored is an HMAC-SHA256 of
// scope and address with a server secret, so a database leak does not reveal
// addresses and the 32-bit IPv4 space cannot simply be hashed back.
import { createHmac } from "node:crypto";

const MIN_SECRET_BYTES = 32;
const BASE64URL = /^[A-Za-z0-9_-]+$/;

/** What is shared by everyone when no trusted client address is available. */
export const NO_CLIENT_ADDRESS = "no-client-address";

export function clientAddress(
  headers: Pick<Headers, "get">,
  env: Record<string, string | undefined> = process.env,
): string {
  if (!env.VERCEL) return NO_CLIENT_ADDRESS;
  const first = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return first || NO_CLIENT_ADDRESS;
}

/** The hex HMAC stored as `rate_limits.key_hash`. */
export function clientKeyHash(secret: Buffer, scope: string, address: string): string {
  if (secret.length < MIN_SECRET_BYTES) {
    throw new Error(`The rate limit secret must be at least ${MIN_SECRET_BYTES} bytes.`);
  }
  return createHmac("sha256", secret).update(`${scope}\n${address}`).digest("hex");
}

/**
 * RATE_LIMIT_SECRET: at least 32 random bytes, base64url encoded. Create one with
 * node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
 * Errors never include the value.
 */
export function getRateLimitSecret(
  env: Record<string, string | undefined> = process.env,
): Buffer {
  const value = env.RATE_LIMIT_SECRET?.trim();
  if (!value) throw new Error("RATE_LIMIT_SECRET is not set.");
  if (!BASE64URL.test(value)) throw new Error("RATE_LIMIT_SECRET must be base64url encoded.");
  const secret = Buffer.from(value, "base64url");
  if (secret.length < MIN_SECRET_BYTES) {
    throw new Error(`RATE_LIMIT_SECRET must hold at least ${MIN_SECRET_BYTES} bytes.`);
  }
  return secret;
}
