import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { listBarberAccounts } from "@/auth/accounts";
import { requireStaff } from "@/auth/require";
import { getDb } from "@/db";
import { Loading } from "../../_components/staff-parts";
import { TimeOffForm } from "../time-off-form";

export const metadata: Metadata = {
  title: "Request time off",
  robots: { index: false, follow: false },
};

export default function RequestTimeOffPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Request />
    </Suspense>
  );
}

async function Request() {
  const staff = await requireStaff();
  // The owner's own time off needs no request.
  if (staff.role === "owner") redirect("/staff/time-off/add");
  if (!staff.barberId) redirect("/staff");
  const barbers = await listBarberAccounts(getDb());
  const name = barbers.find((b) => b.barberId === staff.barberId)?.name ?? staff.name;
  return <TimeOffForm mode="request" barberName={name} />;
}
