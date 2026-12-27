"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { Day, DayAppointment } from "@/booking/day-view";
import { formatTimeRange, timeOffOnDay } from "@/booking/display";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClass } from "@/components/ui/button";
import { CheckIcon, ClockIcon, CrossCircleIcon, WarningIcon } from "@/components/ui/icons";
import { useFocusOn, useReady } from "../_components/client-parts";
import { markVisitAction } from "../_actions/schedule-actions";

type Status = DayAppointment["status"];
type Problem = "error" | "time_taken" | "changed";

/** The day's appointments and time off, in order of time. */
export function DayList({ day, owner, nowIso }: { day: Day; owner: boolean; nowIso: string }) {
  const router = useRouter();
  const ready = useReady();
  const [saving, startSaving] = useTransition();
  const [problem, setProblem] = useState<Problem | null>(null);
  const [marked, setMarked] = useState<string | null>(null);
  const alertBox = useFocusOn<HTMLDivElement>(problem);
  const now = new Date(nowIso);

  // Done and No-show appear when a visit starts: ask the server again then, by
  // its clock. Any day, as a view left open can become today's.
  const nextStart = day.appointments
    .find((a) => a.status === "booked" && a.startsAt > now)
    ?.startsAt.getTime();
  useEffect(() => {
    if (nextStart === undefined) return;
    // A timer cannot wait longer than this; a longer wait fires at once.
    const wait = Math.min(nextStart - Date.parse(nowIso) + 1000, 2 ** 31 - 1);
    const timer = setTimeout(() => router.refresh(), wait);
    return () => clearTimeout(timer);
  }, [nextStart, nowIso, router]);

  // The button that was pressed goes away, so focus moves to its card.
  const cards = useRef(new Map<string, HTMLLIElement>());
  useEffect(() => {
    if (marked && !saving) cards.current.get(marked)?.focus();
  }, [marked, saving]);

  function mark(appointmentId: string, status: Status) {
    setProblem(null);
    setMarked(null);
    startSaving(async () => {
      let result;
      try {
        result = await markVisitAction({ appointmentId, status });
      } catch {
        result = { ok: false, reason: "error" } as const;
      }
      if (result.ok) setMarked(appointmentId);
      else {
        setProblem(
          result.reason === "time_taken"
            ? "time_taken"
            : result.reason === "changed" || result.reason === "not_found"
              ? "changed"
              : "error",
        );
      }
      router.refresh();
    });
  }

  const items = [
    ...day.timeOff.map((off) => ({ startsAt: off.startsAt, off, appointment: null })),
    ...day.appointments.map((appointment) => ({ startsAt: appointment.startsAt, off: null, appointment })),
  ].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());

  return (
    <>
      <div ref={alertBox} tabIndex={-1} className="outline-none empty:hidden">
        {problem === "time_taken" ? (
          <Alert tone="warning" role="alert" title="Can't undo this no-show">
            Someone else booked the time since. The visit stays as a no-show.
          </Alert>
        ) : problem === "changed" ? (
          <Alert tone="warning" role="alert" title="This has changed">
            The appointment was moved or removed. Check the list again.
          </Alert>
        ) : problem === "error" ? (
          <Alert tone="danger" role="alert" title="Something went wrong">
            Your change was not saved. Try again.
          </Alert>
        ) : null}
      </div>

      {day.appointments.length === 0 ? (
        <Alert tone="info" title={day.date === day.today ? "No appointments today" : "No appointments"}>
          Nothing is booked for {day.barberName}.
          {day.date === day.today ? " You can add a walk-in." : ""}
        </Alert>
      ) : null}

      {items.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {items.map(({ off, appointment }) =>
            off ? (
              <li key={off.id} className="flex items-center gap-4 rounded-card border border-line bg-sand p-4">
                <ClockIcon className="size-6 shrink-0" />
                <div>
                  <p className="font-semibold">Time off</p>
                  <p className="text-muted">
                    {timeOffOnDay(off.startsAt, off.endsAt, day.date)} ·{" "}
                    {off.status === "approved" ? "Approved" : "Pending"}
                  </p>
                </div>
              </li>
            ) : (
              <li
                key={appointment.id}
                ref={(element) => {
                  if (element) cards.current.set(appointment.id, element);
                  else cards.current.delete(appointment.id);
                }}
                tabIndex={-1}
                className={`flex flex-col gap-3 rounded-card border p-4 ${
                  appointment.needsNewBarber
                    ? "border-2 border-warn bg-warn-soft"
                    : appointment.status === "completed"
                      ? "border-line bg-pine-soft"
                      : appointment.status === "no_show"
                        ? "border-line bg-sand"
                        : "border-line bg-cream"
                }`}
              >
                <Card
                  appointment={appointment}
                  day={day}
                  owner={owner}
                  started={appointment.startsAt <= now}
                  disabled={!ready || saving}
                  onMark={mark}
                />
              </li>
            ),
          )}
        </ul>
      ) : null}
    </>
  );
}

function Card({
  appointment,
  day,
  owner,
  started,
  disabled,
  onMark,
}: {
  appointment: DayAppointment;
  day: Day;
  owner: boolean;
  started: boolean;
  disabled: boolean;
  onMark: (id: string, status: Status) => void;
}) {
  const { id, status, walkIn, phone, email, needsNewBarber, customerName } = appointment;
  const [free] = appointment.replacements;
  const who = customerName ?? "no name given";
  const what = `${who}, ${formatTimeRange(appointment.startsAt, appointment.endsAt)}`;
  const link = (path: string, extra = "") =>
    `/staff/day/${path}?appointment=${id}&barber=${day.barberId}&date=${day.date}${extra}`;

  return (
    <>
      <div>
        {needsNewBarber ? (
          <p className="mb-1 flex items-center gap-2 font-semibold">
            <WarningIcon className="size-6 shrink-0 text-warn" />
            Needs a new barber
          </p>
        ) : null}
        {walkIn ? <p className="text-sm font-semibold leading-5 text-copper">Walk-in</p> : null}
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-xl leading-7">
            {formatTimeRange(appointment.startsAt, appointment.endsAt)}
          </h2>
          {status === "completed" ? (
            <p className="flex shrink-0 items-center gap-2 font-semibold">
              <CheckIcon className="size-5 text-pine" />
              Done
            </p>
          ) : status === "no_show" ? (
            <p className="flex shrink-0 items-center gap-2 font-semibold whitespace-nowrap">
              <CrossCircleIcon className="size-5" />
              No-show
            </p>
          ) : null}
        </div>
        <p className="font-semibold">{appointment.serviceName}</p>
        {customerName ? (
          <p className="break-words">{customerName}</p>
        ) : (
          <p className="text-muted">No name given</p>
        )}
      </div>
      {phone ? (
        <a
          href={`tel:${phone.replace(/[^\d+]/g, "")}`}
          className="inline-flex min-h-11 items-center self-start font-semibold text-pine underline underline-offset-4"
        >
          {phone}
        </a>
      ) : email ? (
        <a
          href={`mailto:${email}`}
          className="inline-flex min-h-11 items-center self-start font-semibold break-all text-pine underline underline-offset-4"
        >
          {email}
        </a>
      ) : null}

      {needsNewBarber && owner ? (
        free ? (
          <>
            <p>
              <strong>{free.name} is free</strong> at this time.
            </p>
            <a href={link("move", `&to=${free.id}`)} className={buttonClass("primary")}>
              Move to {free.name}
            </a>
          </>
        ) : (
          <p>
            <strong>No one is free</strong> at this time. The customer is asked to pick another time.
          </p>
        )
      ) : null}

      {status !== "booked" ? (
        <Button
          variant="secondary"
          disabled={disabled}
          aria-label={`Undo, ${what}`}
          onClick={() => onMark(id, "booked")}
        >
          Undo
        </Button>
      ) : started || walkIn ? (
        <div className="flex gap-3">
          {started ? (
            <Button disabled={disabled} aria-label={`Done, ${what}`} onClick={() => onMark(id, "completed")}>
              Done
            </Button>
          ) : null}
          {walkIn ? (
            <a href={link("remove")} aria-label={`Remove, ${what}`} className={buttonClass("secondary")}>
              Remove
            </a>
          ) : (
            <Button
              variant="secondary"
              disabled={disabled}
              aria-label={`No-show, ${what}`}
              onClick={() => onMark(id, "no_show")}
            >
              No-show
            </Button>
          )}
        </div>
      ) : null}
    </>
  );
}
