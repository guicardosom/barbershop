"use server";

// Every staff action. A server action can be called by anyone who can send a
// request, so each checks who is asking itself and validates its input with Zod.
// Only sign-in works signed out.

import { headers } from "next/headers";
import { z } from "zod";
import { getDb } from "@/db";
import {
  createBarberAccount,
  deleteBarberAccount,
  resetBarberPassword,
  type UpcomingAppointment,
} from "@/auth/accounts";
import { getAuth } from "@/auth/auth";
import { changeOwnPassword, type PasswordChangeResult } from "@/auth/password";
import { authHeaders, requireOwner, requireStaff } from "@/auth/require";
import { signIn, type SignInDeps, type SignInResult } from "@/auth/sign-in";
import { clientAddress, getRateLimitSecret } from "@/lib/client-address";
import { logError } from "@/lib/log-error";

type Failed = { status: "error" };

async function signInDeps(): Promise<SignInDeps> {
  return {
    db: getDb(),
    auth: getAuth(),
    now: new Date(),
    headers: await authHeaders(),
    rateLimitSecret: getRateLimitSecret(),
    address: clientAddress(await headers()),
  };
}

export async function signInAction(input: unknown): Promise<SignInResult | Failed> {
  try {
    return await signIn(await signInDeps(), input);
  } catch (error) {
    logError("signInAction", error);
    return { status: "error" };
  }
}

export async function signOutAction(): Promise<{ status: "signed_out" } | Failed> {
  try {
    await getAuth().api.signOut({ headers: await authHeaders() });
    return { status: "signed_out" };
  } catch (error) {
    logError("signOutAction", error);
    return { status: "error" };
  }
}

export async function changePasswordAction(input: unknown): Promise<PasswordChangeResult | Failed> {
  // Outside the try: its redirect is thrown, and must reach Next.
  await requireStaff();
  try {
    return await changeOwnPassword(await signInDeps(), input);
  } catch (error) {
    logError("changePasswordAction", error);
    return { status: "error" };
  }
}

const createSchema = z.object({
  barberId: z.uuid(),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email({ error: "Enter a valid email address, like name@example.com." })),
});

export type CreateOutcome =
  | { status: "created"; email: string; password: string }
  | { status: "invalid"; email: string }
  | { status: "barber_unavailable" }
  | Failed;

export async function createAccountAction(input: unknown): Promise<CreateOutcome> {
  await requireOwner();
  try {
    const parsed = createSchema.safeParse(input);
    if (!parsed.success) {
      const message = z.flattenError(parsed.error).fieldErrors.email?.[0];
      return message ? { status: "invalid", email: message } : { status: "error" };
    }
    const result = await createBarberAccount(getDb(), parsed.data);
    if (result.status === "email_taken") {
      return { status: "invalid", email: "This email is already used by another account." };
    }
    if (result.status === "barber_unavailable") return result;
    return { status: "created", email: parsed.data.email, password: result.password };
  } catch (error) {
    logError("createAccountAction", error);
    return { status: "error" };
  }
}

const userIdSchema = z.string().min(1).max(100);

export async function resetPasswordAction(
  userId: unknown,
): Promise<{ status: "reset"; password: string } | { status: "not_found" } | Failed> {
  await requireOwner();
  try {
    return await resetBarberPassword(getDb(), userIdSchema.parse(userId));
  } catch (error) {
    logError("resetPasswordAction", error);
    return { status: "error" };
  }
}

export async function deleteAccountAction(
  userId: unknown,
): Promise<{ status: "deleted"; upcoming: UpcomingAppointment[] } | { status: "not_found" } | Failed> {
  await requireOwner();
  try {
    return await deleteBarberAccount(getDb(), userIdSchema.parse(userId), new Date());
  } catch (error) {
    logError("deleteAccountAction", error);
    return { status: "error" };
  }
}
