// What the day view pages share: who is asking, and the day they may see.
import { redirect } from "next/navigation";
import { listBarberAccounts } from "@/auth/accounts";
import { requireStaff } from "@/auth/require";
import { getDay } from "@/booking/day-view";
import { getDb } from "@/db";

export type Search = Record<string, string | string[] | undefined>;

export const param = (search: Search, name: string): string | undefined => {
  const value = search[name];
  return typeof value === "string" ? value : undefined;
};

export function dayHref(barberId: string, date: string): string {
  return `/staff/day?date=${date}&barber=${barberId}`;
}

export async function loadDay(search: Search) {
  const staff = await requireStaff();
  const db = getDb();
  const owner = staff.role === "owner";
  const barbers = owner
    ? (await listBarberAccounts(db)).map((b) => ({ id: b.barberId, name: b.name }))
    : [];
  const barberId = param(search, "barber") ?? (owner && !staff.barberId ? barbers[0]?.id : undefined);
  const date = param(search, "date");
  const day = await getDay({ barberId, date }, staff, { db, now: () => new Date() });
  // Someone else's schedule or a broken address: their own day. No access: home.
  if (!day) redirect(search.barber || search.date ? "/staff/day" : "/staff");
  return { staff, db, owner, barbers, day, now: new Date() };
}
