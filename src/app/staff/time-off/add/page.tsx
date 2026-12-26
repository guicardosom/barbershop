import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { listBarberAccounts } from "@/auth/accounts";
import { requireOwner } from "@/auth/require";
import { getDb } from "@/db";
import { Loading } from "../../_components/staff-parts";
import { TimeOffForm } from "../time-off-form";

export const metadata: Metadata = {
  title: "Add time off",
  robots: { index: false, follow: false },
};

export default function AddTimeOffPage({ searchParams }: PageProps<"/staff/time-off/add">) {
  return (
    <Suspense fallback={<Loading />}>
      <Add searchParams={searchParams} />
    </Suspense>
  );
}

async function Add({ searchParams }: Pick<PageProps<"/staff/time-off/add">, "searchParams">) {
  const staff = await requireOwner();
  const asked = (await searchParams).barber;
  const barbers = (await listBarberAccounts(getDb())).map((b) => ({ id: b.barberId, name: b.name }));
  const chosen =
    barbers.find((b) => b.id === asked) ?? barbers.find((b) => b.id === staff.barberId) ?? barbers[0];
  if (!chosen) redirect("/staff");
  return <TimeOffForm mode="add" barbers={barbers} barberId={chosen.id} />;
}
