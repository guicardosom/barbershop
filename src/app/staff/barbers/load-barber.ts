// The barber a screen is about. Owner only; an unknown one goes to the list.
import { redirect } from "next/navigation";
import { requireOwner } from "@/auth/require";
import { getDb } from "@/db";
import { getBarber } from "@/owner/barbers";

export async function loadBarber(params: Promise<{ barberId: string }>) {
  await requireOwner();
  const barber = await getBarber(getDb(), (await params).barberId);
  if (!barber) redirect("/staff/barbers");
  return barber;
}
