import type { Metadata } from "next";
import { Suspense } from "react";
import { formatTime, formatWeekday } from "@/booking/display";
import { listServicesOfBarber } from "@/booking/queries";
import { Loading } from "../../_components/staff-parts";
import { dayHref, loadDay, param, type Search } from "../load";
import { WalkInForm } from "./walk-in-form";

export const metadata: Metadata = {
  title: "Add walk-in",
  robots: { index: false, follow: false },
};

export default function WalkInPage({ searchParams }: PageProps<"/staff/day/walk-in">) {
  return (
    <Suspense fallback={<Loading />}>
      <WalkIn searchParams={searchParams} />
    </Suspense>
  );
}

async function WalkIn({ searchParams }: { searchParams: Promise<Search> }) {
  // Today only, whatever date the address carries.
  const { db, day, now } = await loadDay({ barber: param(await searchParams, "barber") });

  return (
    <WalkInForm
      barberId={day.barberId}
      barberName={day.barberName}
      weekday={formatWeekday(day.today)}
      hours={day.hours}
      services={await listServicesOfBarber(db, day.barberId)}
      defaultTime={formatTime(now)}
      back={dayHref(day.barberId, day.today)}
    />
  );
}
