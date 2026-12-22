// Manage token for the customer's private link (docs/decisions.md, D-44).
// token = HMAC-SHA256(secret, appointment id), so emails can rebuild the link
// from the id. The database stores only SHA-256(token), so a database leak
// cannot be used to change bookings.
//
// Never log or print the secret or a token.
import { createHash, createHmac } from "node:crypto";

const MIN_SECRET_BYTES = 32;
const BASE64URL = /^[A-Za-z0-9_-]+$/;

export function manageToken(appointmentId: string, secret: Buffer): string {
  if (secret.length < MIN_SECRET_BYTES) {
    throw new Error(`The manage token secret must be at least ${MIN_SECRET_BYTES} bytes.`);
  }
  return createHmac("sha256", secret).update(appointmentId).digest("base64url");
}

// HMAC-SHA256 as base64url is always 43 characters. Anything else cannot be a
// token, so it is refused before the database is asked.
export const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

/** SHA-256 hex, as stored in appointments.manage_token_hash. */
export function manageTokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * SHA-256 hex of the form's submission id, as stored in
 * appointments.submission_hash. A repeat submit returns the manage token, so
 * the database keeps only this hash: reading it is not enough to replay one.
 */
export function submissionHash(submissionId: string): string {
  return createHash("sha256").update(submissionId.toLowerCase()).digest("hex");
}

/**
 * MANAGE_TOKEN_SECRET: at least 32 random bytes, base64url encoded. Create one with
 * node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
 * Errors never include the value.
 */
export function getManageTokenSecret(
  env: Record<string, string | undefined> = process.env,
): Buffer {
  const value = env.MANAGE_TOKEN_SECRET?.trim();
  if (!value) throw new Error("MANAGE_TOKEN_SECRET is not set.");
  if (!BASE64URL.test(value)) {
    throw new Error("MANAGE_TOKEN_SECRET must be base64url encoded.");
  }
  const secret = Buffer.from(value, "base64url");
  if (secret.length < MIN_SECRET_BYTES) {
    throw new Error(`MANAGE_TOKEN_SECRET must hold at least ${MIN_SECRET_BYTES} bytes.`);
  }
  return secret;
}
