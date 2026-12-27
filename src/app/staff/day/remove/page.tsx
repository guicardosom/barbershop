import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { formatDayHeading, formatTimeRange } from "@/booking/display";
import { Loading } from "../../_components/staff-parts";
import { dayHref, loadDay, param, type Search } from "../load";
import { RemoveForm } from "./remove-form";

export const metadata: Metadata = {
  title: "Remove walk-in",
  robots: { index: false, follow: false },
};

export default function RemovePage({ searchParams }: PageProps<"/staff/day/remove">) {
  return (
    <Suspense fallback={<Loading />}>
      <Remove searchParams={searchParams} />
    </Suspense>
  );
}

async function Remove({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const { day } = await loadDay(search);
  const walkIn = day.appointments.find((a) => a.id === param(search, "appointment") && a.walkIn);
  if (!walkIn) redirect(dayHref(day.barberId, day.date));
  const minutes = Math.round((walkIn.endsAt.getTime() - walkIn.startsAt.getTime()) / 60_000);
  const today = day.date === day.today;

  return (
    <RemoveForm
      appointmentId={walkIn.id}
      back={dayHref(day.barberId, day.date)}
      eyebrow={today ? `Today · ${day.barberName}` : day.barberName}
      rows={[
        ["Walk-in", walkIn.customerName ?? "No name given"],
        ["Service", `${walkIn.serviceName} · ${minutes} min`],
        [
          "When",
          <>
            {today ? "Today" : formatDayHeading(day.date)}
            <span className="block text-sm font-normal text-muted">
              {formatTimeRange(walkIn.startsAt, walkIn.endsAt)}
            </span>
          </>,
        ],
      ]}
    />
  );
}
