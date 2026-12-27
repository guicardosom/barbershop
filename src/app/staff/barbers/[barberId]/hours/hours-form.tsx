"use client";

import { useState, type FormEvent } from "react";
import { formatHours } from "@/booking/display";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClass } from "@/components/ui/button";
import { ErrorIcon } from "@/components/ui/icons";
import { useFocusOn } from "../../../_components/client-parts";
import { setBarberHoursAction } from "../../../_actions/owner-actions";
import { Note, SaveFailed } from "../../../_components/owner-parts";
import { Actions, BackLink, Screen, Title } from "../../../_components/staff-parts";
import { ChangeSaved, ConfirmChange } from "../../change-screens";
import {
  WEEKDAYS,
  dayText,
  readDay,
  shopPeriods,
  type DayError,
  type DayText,
  type Period,
} from "../../hours-text";
import { crowdedDays } from "../../../../../owner/crowded-days";
import { useBarberChange } from "../../use-barber-change";

const BOXES = ["Morning start", "Morning end", "Afternoon start", "Afternoon end"];

export function HoursForm({ barberId, name, hours }: { barberId: string; name: string; hours: Period[] }) {
  const [week, setWeek] = useState(() => WEEKDAYS.map((_, i) => dayText(hours.filter((h) => h.weekday === i + 1))));
  const [errors, setErrors] = useState<(DayError | null)[]>([]);
  const [invalid, setInvalid] = useState<object | null>(null);

  // A day the shop is closed is always off.
  const read = () => week.map((typed, i) => (shopPeriods(i + 1).length ? readDay(i + 1, typed) : { periods: [] }));
  const change = useBarberChange((seen) =>
    setBarberHoursAction({
      barberId,
      hours: read().flatMap((day) => ("periods" in day ? day.periods : [])),
      seen,
    }),
  );
  const alertBox = useFocusOn<HTMLDivElement>(invalid ?? change.failed);
  const back = `/staff/barbers/${barberId}`;
  const wrong = errors.filter(Boolean).length;

  if (change.saved) return <ChangeSaved what={`${name}'s hours are saved.`} affected={change.saved} />;

  if (change.affected) {
    return (
      <ConfirmChange
        barberName={name}
        title={`Change ${name}'s hours?`}
        intro={`${name} won't work some of the times below any more.`}
        affected={change.affected}
        changed={change.changed}
        failed={change.failed}
        ready={change.ready}
        sending={change.sending}
        onSave={change.save}
        onBack={change.reset}
      />
    );
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = read().map((day) => ("error" in day ? day.error : null));
    setErrors(found);
    setInvalid(found.some(Boolean) ? {} : null);
    if (!found.some(Boolean)) void change.save();
  }

  return (
    <Screen>
      <BackLink href={back}>{name}</BackLink>
      <Title eyebrow="Owner" intro="Monday to Sunday.">
        Weekly hours for {name}
      </Title>
      <div ref={alertBox} tabIndex={-1} className="flex flex-col gap-3 outline-none empty:hidden">
        {change.failed ? <SaveFailed /> : null}
        {wrong > 0 ? (
          <Alert tone="danger" role="alert" title={`Fix ${wrong} ${wrong === 1 ? "day" : "days"}`}>
            Some times need a change before you can save.
          </Alert>
        ) : null}
      </div>
      <Note>
        Type times like 9:00 am. Leave a day blank for a day off. Up to two periods a day, inside the shop&apos;s
        hours.
      </Note>
      {crowdedDays(hours).length > 0 ? (
        <Alert tone="warning" title="Not every period is shown">
          {name} has more than two periods on {crowdedDays(hours).map((day) => WEEKDAYS[day - 1]).join(", ")}. These hours can&apos;t be
          changed here, as saving would delete some.
        </Alert>
      ) : null}
      <form method="post" noValidate onSubmit={submit}>
        <fieldset disabled={change.sending} className="flex min-w-0 flex-col gap-4">
          {WEEKDAYS.map((day, i) => (
            <Day
              key={day}
              day={day}
              barberName={name}
              weekday={i + 1}
              typed={week[i]}
              error={errors[i] ?? null}
              onChange={(box, value) => {
                setErrors((now) => now.map((e, at) => (at === i ? null : e)));
                setWeek((now) =>
                  now.map((d, at) => (at === i ? (d.map((v, b) => (b === box ? value : v)) as DayText) : d)),
                );
              }}
            />
          ))}
          <Actions>
            <Button type="submit" disabled={!change.ready || change.sending || crowdedDays(hours).length > 0}>
              {change.sending ? "Saving hours…" : "Save hours"}
            </Button>
            <a href={back} className={buttonClass("secondary")}>
              Cancel
            </a>
          </Actions>
        </fieldset>
      </form>
    </Screen>
  );
}

function Day({
  day,
  barberName,
  weekday,
  typed,
  error,
  onChange,
}: {
  day: string;
  barberName: string;
  weekday: number;
  typed: DayText;
  error: DayError | null;
  onChange: (box: number, value: string) => void;
}) {
  const open = shopPeriods(weekday);
  const hintId = `${day}-hours`;
  const errorId = `${day}-error`;
  if (open.length === 0) {
    return (
      <fieldset className="min-w-0 rounded-card border border-line bg-sand px-4 pt-2 pb-4">
        <legend className="px-1 font-semibold">{day}</legend>
        <p>
          The shop is closed. {barberName} has the day off.
        </p>
      </fieldset>
    );
  }
  return (
    <fieldset
      aria-describedby={hintId}
      className="min-w-0 rounded-card border border-line px-4 pt-2 pb-4"
    >
      <legend className="px-1 font-semibold">{day}</legend>
      <p id={hintId} className="text-sm leading-5 text-muted">
        Shop hours: {open.map((p) => formatHours([p])).join(", ")}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {BOXES.map((label, box) => (
          <label key={label} className="block min-w-0 font-semibold leading-[22px]">
            {label}
            <input
              value={typed[box]}
              onChange={(event) => onChange(box, event.target.value)}
              autoComplete="off"
              aria-invalid={error?.fields[box] ? true : undefined}
              aria-describedby={error?.fields[box] ? errorId : undefined}
              className={`mt-2 block min-h-12 w-full rounded-control border-2 bg-surface px-3 text-base font-normal ${
                error?.fields[box] ? "border-danger" : "border-line-strong"
              }`}
            />
          </label>
        ))}
      </div>
      {error ? (
        <p id={errorId} className="mt-2 flex gap-2 text-sm leading-5 font-semibold text-danger">
          <ErrorIcon className="size-5 shrink-0" />
          <span>{error.message}</span>
        </p>
      ) : null}
    </fieldset>
  );
}
