// The barber an account screen is about. Owner only; anything that no longer
// fits (no such barber, or the screen does not apply) goes back to the list.
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { listBarberAccounts } from "@/auth/accounts";
import { requireOwner } from "@/auth/require";

export async function loadBarber(params: Promise<{ barberId: string }>) {
  await requireOwner();
  const { barberId } = await params;
  const barber = (await listBarberAccounts(getDb())).find((b) => b.barberId === barberId);
  if (!barber) redirect("/staff/accounts");
  return barber;
}

/** The barber, only if they have a barber login (not the owner's). */
export async function loadBarberWithLogin(params: Promise<{ barberId: string }>) {
  const { barberId, name, userId, email, role } = await loadBarber(params);
  if (!userId || !email || role !== "barber") redirect("/staff/accounts");
  return { barberId, name, userId, email };
}
