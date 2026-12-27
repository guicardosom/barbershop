import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireOwner } from "@/auth/require";
import { formatDayHeading, formatTimeRange } from "@/booking/display";
import { Loading } from "../../_components/staff-parts";
import { dayHref, loadDay, param, type Search } from "../load";
import { MoveForm } from "./move-form";

export const metadata: Metadata = {
  title: "Move booking",
  robots: { index: false, follow: false },
};

export default function MovePage({ searchParams }: PageProps<"/staff/day/move">) {
  return (
    <Suspense fallback={<Loading />}>
      <Move searchParams={searchParams} />
    </Suspense>
  );
}

async function Move({ searchParams }: { searchParams: Promise<Search> }) {
  await requireOwner();
  const search = await searchParams;
  const { day } = await loadDay(search);
  const appointment = day.appointments.find((a) => a.id === param(search, "appointment"));
  const to = appointment?.replacements.find((b) => b.id === param(search, "to"));
  // Moved already, or that barber is no longer free: the day says what is true now.
  if (!appointment || !to) redirect(dayHref(day.barberId, day.date));
  const minutes = Math.round((appointment.endsAt.getTime() - appointment.startsAt.getTime()) / 60_000);

  return (
    <MoveForm
      appointmentId={appointment.id}
      current={{ startsAt: appointment.startsAt.toISOString(), barberId: day.barberId }}
      to={to}
      back={dayHref(day.barberId, day.date)}
      rows={[
        ["Customer", appointment.customerName ?? "No name given"],
        ["Service", `${appointment.serviceName} · ${minutes} min`],
        [
          "When",
          <>
            {formatDayHeading(day.date)}
            <span className="block text-sm font-normal text-muted">
              {formatTimeRange(appointment.startsAt, appointment.endsAt)}
            </span>
          </>,
        ],
        ["Barber", `${day.barberName} → ${to.name}`],
      ]}
    />
  );
}
