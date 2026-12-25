// Staff sign-in: validate, count the attempt, then ask Better Auth.
import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { clientKeyHash } from "../lib/client-address";
import { hitRateLimit } from "../lib/rate-limit";
import { user } from "../db/schema";
import { MAX_PASSWORD_LENGTH } from "./auth";
import { withLockedLogin, type LockedDeps } from "./locked-login";

export const signInSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email({ error: "Enter your email address." })),
  password: z
    .string()
    .min(1, { error: "Enter your password." })
    .max(MAX_PASSWORD_LENGTH, { error: "That password is too long." }),
});

export type SignInDeps = LockedDeps & {
  now: Date;
  /** Of the request, for the session cookie. */
  headers: Headers;
  rateLimitSecret: Buffer;
  /** From clientAddress(). Only its hash is stored. */
  address: string;
};

export type SignInResult =
  | { status: "signed_in" }
  | { status: "invalid"; fields: { email?: string; password?: string } }
  /** One answer for an unknown email and a wrong password. */
  | { status: "wrong_details" }
  | { status: "too_many_attempts" };

export async function signIn(deps: SignInDeps, input: unknown): Promise<SignInResult> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) {
    const errors = z.flattenError(parsed.error).fieldErrors;
    return { status: "invalid", fields: { email: errors.email?.[0], password: errors.password?.[0] } };
  }

  const keyHash = clientKeyHash(deps.rateLimitSecret, "login", deps.address);
  const limit = await hitRateLimit({ db: deps.db, now: deps.now, scope: "login", keyHash });
  if (!limit.allowed) return { status: "too_many_attempts" };

  try {
    await withLockedLogin(deps, eq(user.email, parsed.data.email), "share", (auth) =>
      auth.api.signInEmail({ body: parsed.data, headers: deps.headers }),
    );
  } catch (error) {
    if (error instanceof APIError && error.status === "UNAUTHORIZED") return { status: "wrong_details" };
    throw error;
  }
  return { status: "signed_in" };
}
