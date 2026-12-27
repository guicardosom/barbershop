// The service a screen is about. Owner only; an unknown one goes to the list.
import { redirect } from "next/navigation";
import { requireOwner } from "@/auth/require";
import { getDb } from "@/db";
import { listServices } from "@/owner/services";

export async function loadService(params: Promise<{ serviceId: string }>) {
  await requireOwner();
  const { serviceId } = await params;
  const service = (await listServices(getDb(), new Date())).find((s) => s.id === serviceId);
  if (!service) redirect("/staff/services");
  return service;
}
