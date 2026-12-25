// A signed-in person changes their own password. It needs the current one, and
// signs out their other sessions.
import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { user } from "../db/schema";
import { clientKeyHash } from "../lib/client-address";
import { hitRateLimit } from "../lib/rate-limit";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "./auth";
import { withLockedLogin } from "./locked-login";
import type { SignInDeps } from "./sign-in";

export const passwordChangeSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, { error: "Enter your current password." })
      .max(MAX_PASSWORD_LENGTH, { error: "That password is too long." }),
    newPassword: z
      .string()
      .min(MIN_PASSWORD_LENGTH, { error: `Use at least ${MIN_PASSWORD_LENGTH} characters.` })
      .max(MAX_PASSWORD_LENGTH, { error: "That password is too long." }),
    confirmPassword: z.string(),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    error: "Passwords don't match.",
    path: ["confirmPassword"],
  });

export type PasswordChangeResult =
  | { status: "changed" }
  | { status: "invalid"; fields: { currentPassword?: string; newPassword?: string; confirmPassword?: string } }
  | { status: "wrong_password" }
  | { status: "too_many_attempts" }
  | { status: "signed_out" };

export async function changeOwnPassword(deps: SignInDeps, input: unknown): Promise<PasswordChangeResult> {
  const parsed = passwordChangeSchema.safeParse(input);
  if (!parsed.success) {
    const errors = z.flattenError(parsed.error).fieldErrors;
    return {
      status: "invalid",
      fields: {
        currentPassword: errors.currentPassword?.[0],
        newPassword: errors.newPassword?.[0],
        confirmPassword: errors.confirmPassword?.[0],
      },
    };
  }

  const keyHash = clientKeyHash(deps.rateLimitSecret, "password", deps.address);
  const limit = await hitRateLimit({ db: deps.db, now: deps.now, scope: "password", keyHash });
  if (!limit.allowed) return { status: "too_many_attempts" };

  const { currentPassword, newPassword } = parsed.data;
  const current = await deps.authOn(deps.db).api.getSession({ headers: deps.headers });
  if (!current) return { status: "signed_out" };

  try {
    // Better Auth checks the session again once the lock is held, so a reset
    // that got there first is seen.
    await withLockedLogin(deps, eq(user.id, current.user.id), "update", (auth) =>
      auth.api.changePassword({
        body: { currentPassword, newPassword, revokeOtherSessions: true },
        headers: deps.headers,
      }),
    );
  } catch (error) {
    if (error instanceof APIError && error.status === "UNAUTHORIZED") return { status: "signed_out" };
    if (error instanceof APIError && error.body?.code === "INVALID_PASSWORD") return { status: "wrong_password" };
    throw error;
  }
  return { status: "changed" };
}
