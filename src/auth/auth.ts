// Better Auth, for staff only. It is called from server code (`auth.api.*`)
// and no /api/auth route is mounted, so it has no public endpoints: no sign-up,
// no reset. Because of that its own rate limit never runs (server calls are not
// limited), so sign-in.ts and password.ts count attempts themselves.
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { getDb } from "../db";
import * as schema from "../db/schema";
import { baseUrl } from "../lib/base-url";
import type { Db } from "../booking/queries";

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

const SESSION_SECONDS = 7 * 24 * 60 * 60;
const MIN_SECRET_LENGTH = 32;

export function createAuth(options: { db: Db; secret: string; baseURL?: string }) {
  return betterAuth({
    database: drizzleAdapter(options.db, {
      provider: "pg",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
      },
    }),
    secret: options.secret,
    baseURL: options.baseURL,
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: MAX_PASSWORD_LENGTH,
    },
    // A week from signing in, then sign in again. No cookie cache, so a
    // sign-out, reset or deletion applies on the very next request.
    session: { expiresIn: SESSION_SECONDS, disableSessionRefresh: true },
    // Better Auth's messages can hold email addresses and query values.
    logger: { disabled: true },
    telemetry: { enabled: false },
    advanced: { ipAddress: { disableIpTracking: true } },
    // Must stay last: it sets the cookies from server actions.
    plugins: [nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;

export function getAuthSecret(env: Record<string, string | undefined> = process.env): string {
  const secret = env.BETTER_AUTH_SECRET?.trim();
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set.");
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new Error(`BETTER_AUTH_SECRET must be at least ${MIN_SECRET_LENGTH} characters.`);
  }
  return secret;
}

let auth: Auth | undefined;

/** The same setup on another connection: a transaction (locked-login.ts). */
export function authOn(db: Parameters<typeof createAuth>[0]["db"]): Auth {
  return createAuth({ db, secret: getAuthSecret(), baseURL: baseUrl(process.env) ?? undefined });
}

// Created on first use, like getDb(), so a build needs no secret.
export function getAuth(): Auth {
  auth ??= authOn(getDb());
  return auth;
}
