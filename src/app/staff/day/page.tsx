import type { Metadata } from "next";
import { Suspense } from "react";
import { addDays, formatDayHeading, relativeDay } from "@/booking/display";
import { buttonClass } from "@/components/ui/button";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/ui/icons";
import { BarberLinks } from "../_components/barber-picker";
import { BackLink, Loading, Screen, Title } from "../_components/staff-parts";
import { DayList } from "./day-list";
import { dayHref, loadDay, type Search } from "./load";

export const metadata: Metadata = {
  title: "Day view",
  robots: { index: false, follow: false },
};

export default function DayPage({ searchParams }: PageProps<"/staff/day">) {
  return (
    <Suspense fallback={<Loading />}>
      <Day searchParams={searchParams} />
    </Suspense>
  );
}

async function Day({ searchParams }: { searchParams: Promise<Search> }) {
  const { owner, barbers, day, now } = await loadDay(await searchParams);
  const relative = relativeDay(day.date, day.today);
  const eyebrow = owner
    ? ["Owner view", relative].filter(Boolean).join(" · ")
    : [relative, day.barberName].filter(Boolean).join(" · ");

  return (
    <Screen>
      <BackLink href="/staff">Staff home</BackLink>
      <Title eyebrow={eyebrow}>{formatDayHeading(day.date)}</Title>
      <div className="grid grid-cols-2 gap-3">
        <a
          href={dayHref(day.barberId, addDays(day.date, -1))}
          className="flex min-h-12 items-center justify-center gap-2 rounded-control border-2 border-line-strong bg-surface font-semibold"
        >
          <ChevronLeftIcon className="size-5" />
          Previous day
        </a>
        <a
          href={dayHref(day.barberId, addDays(day.date, 1))}
          className="flex min-h-12 items-center justify-center gap-2 rounded-control border-2 border-line-strong bg-surface font-semibold"
        >
          Next day
          <ChevronRightIcon className="size-5" />
        </a>
      </div>
      {owner ? (
        <BarberLinks barbers={barbers} current={day.barberId} href={(id) => dayHref(id, day.date)} />
      ) : null}
      {day.date === day.today ? (
        <a href={`/staff/day/walk-in?barber=${day.barberId}`} className={buttonClass("primary")}>
          Add walk-in
        </a>
      ) : null}
      <DayList day={day} owner={owner} nowIso={now.toISOString()} />
      {day.date > day.today ? (
        <p className="text-muted">
          Walk-ins can only be added for today. Done and No-show appear once a visit has started.
        </p>
      ) : null}
    </Screen>
  );
}
