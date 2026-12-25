// The guards pages and server actions call. Each one checks for itself: there
// is no proxy, and a server action can be called without its page.
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "../db";
import { getAuth } from "./auth";
import { getStaff, type Staff } from "./staff";

export const SIGN_IN_PATH = "/staff/sign-in";

export async function requireStaff(): Promise<Staff> {
  // headers() first: it marks the caller as per-request under Cache Components.
  const requestHeaders = await headers();
  const staff = await getStaff({ db: getDb(), auth: getAuth() }, requestHeaders);
  if (!staff) redirect(SIGN_IN_PATH);
  return staff;
}

export async function requireOwner(): Promise<Staff> {
  const staff = await requireStaff();
  if (staff.role !== "owner") redirect("/staff");
  return staff;
}
