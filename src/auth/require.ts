// The guards pages and server actions call. Each one checks for itself: there
// is no proxy, and a server action can be called without its page.
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "../db";
import { getAuth } from "./auth";
import { getStaff, type Staff } from "./staff";

export const SIGN_IN_PATH = "/staff/sign-in";

/**
 * The request's headers with its cookies as they are now. A server action that
 * sets a new session cookie (a password change) renders the page again in the
 * same request, where headers() still holds the old cookie and cookies() the
 * new one.
 */
export async function authHeaders(): Promise<Headers> {
  const current = new Headers(await headers());
  current.set("cookie", (await cookies()).toString());
  return current;
}

export async function requireStaff(): Promise<Staff> {
  // Reading headers also marks the caller as per-request under Cache Components.
  const requestHeaders = await authHeaders();
  const staff = await getStaff({ db: getDb(), auth: getAuth() }, requestHeaders);
  if (!staff) redirect(SIGN_IN_PATH);
  return staff;
}

export async function requireOwner(): Promise<Staff> {
  const staff = await requireStaff();
  if (staff.role !== "owner") redirect("/staff");
  return staff;
}
