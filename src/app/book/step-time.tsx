"use client";

import { useEffect, useState } from "react";
import {
  adjacentDay,
  bookableDates,
  formatDayHeading,
  groupSlots,
  shopToday,
  weekStrip,
} from "@/booking/display";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon } from "@/components/ui/icons";
import { RadioCard } from "@/components/ui/radio-card";
import { StepFrame, SummaryBar, type FrameProps } from "./frame";
import type { ServiceOption } from "./types";

type Result =
  | { key: string; status: "ready"; slots: string[] }
  | { key: string; status: "error"; tooMany?: boolean };

type Props = {
  frame: Omit<FrameProps, "step" | "heading" | "children" | "asideAction" | "bar" | "onBack"> & {
    onBack: () => void;
  };
  service: ServiceOption;
  /** A barber's id, or "any". */
  barberId: string;
  /** For the booking flow's summary line. Not needed when `bar` is given. */
  barberLabel?: string;
  /** The shop-local date being shown, "2027-03-14". */
  date: string;
  onDate: (date: string) => void;
  startsAt: string | null;
  onStartsAt: (startsAt: string) => void;
  /** The server's clock. Today and the booking window come from it, never the browser's. */
  serverNow: string;
  onServerNow: (now: string) => void;
  /** Changes to refetch the times, for example after a "slot taken". */
  refreshKey: number;
  onContinue: () => void;
  onChangeBarber?: () => void;
  priceText?: string;
  /** Used when rescheduling: its own step number and line above the heading. */
  step?: number;
  bar?: React.ReactNode;
  requestHeaders?: Record<string, string>;
  /** A start time to leave out of the list. */
  hiddenStart?: string;
};

export function StepTime(props: Props) {
  const {
    frame,
    service,
    barberId,
    barberLabel,
    date,
    onDate,
    startsAt,
    onStartsAt,
    serverNow,
    onServerNow,
    refreshKey,
    onContinue,
    onChangeBarber,
    priceText,
    step = 3,
    bar,
    requestHeaders,
    hiddenStart,
  } = props;

  const now = new Date(serverNow);
  const strip = weekStrip(date, now);
  const bookable = bookableDates(now);
  const requestKey = `${service.id}|${barberId}|${date}|${refreshKey}`;
  const [result, setResult] = useState<Result | null>(null);
  const [retry, setRetry] = useState(0);

  // Times come from the server for the chosen day, never cached.
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ serviceId: service.id, barberId, date });
    fetch(`/api/slots?${query}`, {
      cache: "no-store",
      headers: requestHeaders,
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.status === 429) {
          setResult({ key: requestKey, status: "error", tooMany: true });
          return;
        }
        if (!response.ok) throw new Error("slots");
        const body = (await response.json()) as { now: string; slots: string[] };
        onServerNow(body.now);
        setResult({ key: requestKey, status: "ready", slots: body.slots });
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setResult({ key: requestKey, status: "error" });
      });
    return () => controller.abort();
    // onServerNow only stores the clock; the request depends on the key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey, retry]);

  const current = result && result.key === requestKey ? result : null;
  const slots =
    current?.status === "ready" ? current.slots.filter((slot) => slot !== hiddenStart) : null;
  const groups = slots ? groupSlots(slots, service.durationMinutes) : [];
  const chosen = startsAt && slots?.includes(startsAt) ? startsAt : null;

  const previousDay = adjacentDay(date, -1, now);
  const nextDay = adjacentDay(date, 1, now);

  return (
    <StepFrame
      {...frame}
      step={step}
      heading="Pick a day and time"
      bar={
        bar ?? (
          <SummaryBar lead={service.name} rest={barberLabel} price={priceText} onChange={onChangeBarber} />
        )
      }
    >
      <div>
        <div className="flex items-center justify-between gap-3">
          <WeekArrow
            label="Previous week"
            disabled={!strip.previousWeek}
            onClick={() => strip.previousWeek && onDate(strip.previousWeek)}
          >
            <ChevronLeftIcon className="size-6" />
          </WeekArrow>
          <p className="font-semibold" aria-live="polite">
            {strip.rangeLabel}
          </p>
          <WeekArrow
            label="Next week"
            disabled={!strip.nextWeek}
            onClick={() => strip.nextWeek && onDate(strip.nextWeek)}
          >
            <ChevronRightIcon className="size-6" />
          </WeekArrow>
        </div>

        <div role="group" aria-label={`Days, ${strip.rangeLabel}`} className="mt-3 grid grid-cols-7 gap-1 md:gap-2">
          {strip.days.map((day) => {
            const selected = day.date === date;
            return (
              <button
                key={day.date}
                type="button"
                disabled={day.disabled}
                aria-pressed={selected}
                onClick={() => onDate(day.date)}
                className={`flex min-h-16 flex-col items-center justify-center rounded-control border-2 transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40 ${
                  selected
                    ? "border-pine bg-pine text-white"
                    : "border-line-strong bg-surface hover:bg-pine-soft"
                }`}
              >
                {/* The full date for screen readers; the short one is what the eye sees. */}
                <span className="sr-only">{formatDayHeading(day.date)}</span>
                <span aria-hidden="true" className="text-sm leading-5">
                  {day.weekday}
                </span>
                <span aria-hidden="true" className="text-xl leading-7 font-semibold">
                  {day.dayOfMonth}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <h2 id="day-heading">{formatDayHeading(date)}</h2>
        <p className="mt-1 text-sm leading-5 text-muted">
          Times shown in Toronto time. A {service.name.toLowerCase()} takes {service.durationMinutes} min.
        </p>
      </div>

      {/* Always on the page, so a screen reader hears the times arrive. */}
      <p role="status" className="sr-only">
        {slots === null ? "" : slots.length === 1 ? "1 time available" : `${slots.length} times available`}
      </p>

      {current === null ? (
        <div role="status">
          <p className="font-semibold">Loading times…</p>
          <div aria-hidden="true" className="mt-3 flex flex-col gap-3 md:grid md:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <span key={i} className="h-14 rounded-card border-2 border-line bg-sand motion-safe:animate-pulse" />
            ))}
          </div>
        </div>
      ) : current.status === "error" ? (
        <Alert
          tone="danger"
          title={current.tooMany ? "Too many requests" : "Times could not be loaded"}
          role="alert"
          actions={
            <Button variant="secondary" onClick={() => setRetry((n) => n + 1)}>
              Try again
            </Button>
          }
        >
          {current.tooMany
            ? "Please wait a minute, then try again."
            : "Check your connection and try again."}
        </Alert>
      ) : groups.length === 0 ? (
        <>
          <Alert tone="info" title="No times on this day">
            {date === bookable.last
              ? "You can book up to 30 days ahead. This is the last day you can pick."
              : date === bookable.first && date === shopToday(now)
                ? "The shop has no more times today. Try the next day."
                : "Every time is taken or the shop is closed. Try another day."}
          </Alert>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" disabled={!previousDay} onClick={() => previousDay && onDate(previousDay)}>
              ← Previous day
            </Button>
            <Button variant="secondary" disabled={!nextDay} onClick={() => nextDay && onDate(nextDay)}>
              Next day →
            </Button>
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-5">
          {groups.map((group) => (
            <fieldset key={group.period} className="min-w-0">
              <legend className="mb-2 font-semibold text-copper">{group.label}</legend>
              <div className="flex flex-col gap-3 md:grid md:grid-cols-3">
                {group.times.map((time) => (
                  <RadioCard
                    key={time.startsAt}
                    indicator="check"
                    name="time"
                    value={time.startsAt}
                    checked={time.startsAt === chosen}
                    onChange={() => onStartsAt(time.startsAt)}
                  >
                    <span className="flex items-center justify-between gap-3 md:flex-col md:justify-center md:gap-0 md:text-center">
                      <span className="flex items-center gap-2 text-lg font-semibold">
                        <CheckIcon className="hidden size-5 text-pine md:group-has-checked:block" />
                        {time.start}
                      </span>
                      <span className="text-muted">ends {time.end}</span>
                    </span>
                  </RadioCard>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      )}

      <div className="mt-auto pt-2">
        <Button disabled={!chosen} onClick={onContinue}>
          Continue
        </Button>
      </div>
    </StepFrame>
  );
}

function WeekArrow({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-[52px] place-items-center rounded-control border-2 border-line-strong bg-surface text-ink transition-colors duration-150 hover:bg-pine-soft disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  );
}
