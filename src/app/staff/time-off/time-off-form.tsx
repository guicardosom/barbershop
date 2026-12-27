"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { formatDayHeading } from "@/booking/display";
import { parseClockText, parseDateText } from "@/booking/form-text";
import type { Affected } from "@/booking/time-off";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClass } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { CheckIcon } from "@/components/ui/icons";
import { RadioCard } from "@/components/ui/radio-card";
import { Heading } from "../../book/booking-parts";
import { BarberRadios, type PickerBarber } from "../_components/barber-picker";
import { useFocusOn, useReady } from "../_components/client-parts";
import { requestTimeOffAction } from "../_actions/schedule-actions";
import { Actions, BackLink, Facts, Screen, Title } from "../_components/staff-parts";
import { AffectedList, affectedTitle, NOTHING_CANCELLED } from "./parts";

type Errors = Partial<Record<"fromDate" | "toDate" | "fromTime" | "toTime" | "note", string>>;

type Sent = { fromDate: string; toDate: string; fromTime?: string; toTime?: string; note: string };

type Props =
  /** A barber asks, and waits for the owner. */
  | { mode: "request"; barberName: string }
  /** The owner adds time off, approved at once. */
  | { mode: "add"; barbers: PickerBarber[]; barberId: string };

function read(data: FormData, times: boolean): { values?: Sent; errors: Errors } {
  const text = (name: string) => String(data.get(name) ?? "").trim();
  const errors: Errors = {};
  const date = (name: "fromDate" | "toDate", missing: string) => {
    const parsed = parseDateText(text(name));
    if (!parsed) errors[name] = text(name) ? "Enter a date like January 8, 2027." : missing;
    return parsed;
  };
  const time = (name: "fromTime" | "toTime", example: string) => {
    if (!times) return undefined;
    const parsed = parseClockText(text(name));
    if (!parsed) errors[name] = `Enter a time like ${example}.`;
    return parsed ?? undefined;
  };
  const fromDate = date("fromDate", "Choose a start date.");
  const toDate = date("toDate", "Choose an end date.");
  const fromTime = time("fromTime", "9:00 am");
  const toTime = time("toTime", "6:00 pm");
  if (fromDate && toDate && toDate < fromDate) {
    errors.toDate = "The end date can't be before the start date.";
  } else if (fromDate && fromDate === toDate && fromTime && toTime && toTime <= fromTime) {
    errors.toTime = "The end time must be after the start time.";
  }
  if (text("note").length > 100) errors.note = "Use 100 characters or fewer.";
  if (Object.keys(errors).length > 0 || !fromDate || !toDate) return { errors };
  return { values: { fromDate, toDate, fromTime, toTime, note: text("note") }, errors };
}

export function TimeOffForm(props: Props) {
  const ready = useReady();
  const adding = props.mode === "add";
  const [barberId, setBarberId] = useState(props.mode === "add" ? props.barberId : "");
  const [times, setTimes] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [sending, setSending] = useState(false);
  const [affected, setAffected] = useState<Affected[] | null>(null);
  const [problem, setProblem] = useState<"past" | "error" | null>(null);
  // As it was sent and saved, not as the form reads by then.
  const [done, setDone] = useState<{ sent: Sent; barberName: string; approved: boolean } | null>(null);
  const alertBox = useFocusOn<HTMLDivElement>(problem);
  const affectedBox = useFocusOn<HTMLDivElement>(affected);

  const barberName =
    props.mode === "add" ? (props.barbers.find((b) => b.id === barberId)?.name ?? "") : props.barberName;
  const back = adding ? "/staff/time-off/requests" : "/staff/time-off";

  /** The list shown belongs to what was in the form. */
  function changed() {
    setAffected(null);
    setProblem(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { values, errors: found } = read(new FormData(event.currentTarget), times);
    setErrors(found);
    setProblem(null);
    if (!values) return;
    setSending(true);
    let result;
    try {
      result = await requestTimeOffAction({
        ...values,
        barberId: adding ? barberId : undefined,
        seen: affected?.map((a) => a.id) ?? [],
      });
    } catch {
      result = { ok: false, reason: "error" } as const;
    }
    setSending(false);
    if (result.ok) setDone({ sent: values, barberName, approved: result.status === "approved" });
    else if (result.reason === "confirm") setAffected(result.affected);
    else if (result.reason === "ends_before_start") {
      setErrors({ toTime: "The end time must be after the start time." });
    } else setProblem(result.reason === "in_past" ? "past" : "error");
  }

  if (done) return <Done {...done} adding={adding} />;

  return (
    <Screen>
      <BackLink href={back}>{adding ? "Time off requests" : "Time off"}</BackLink>
      <Title
        eyebrow={adding ? "Owner" : barberName}
        intro={adding ? "Approved straight away." : "The owner has to approve it."}
      >
        {adding ? "Add time off" : "Request time off"}
      </Title>
      <div ref={alertBox} tabIndex={-1} className="outline-none empty:hidden">
        {problem === "past" ? (
          <Alert tone="warning" role="alert" title="That time has passed">
            Choose dates that have not ended yet.
          </Alert>
        ) : problem === "error" ? (
          <Alert tone="danger" role="alert" title="Something went wrong">
            The time off was not saved. Try again.
          </Alert>
        ) : null}
      </div>
      <form method="post" noValidate onSubmit={submit} onChange={changed}>
        {/* No edits while it is being saved: the answer is about what was sent. */}
        <fieldset disabled={sending} className="flex min-w-0 flex-col gap-5">
          {props.mode === "add" ? (
            <BarberRadios barbers={props.barbers} current={barberId} onSelect={setBarberId} />
          ) : null}
          <fieldset>
            <legend className={adding ? "sr-only" : "font-semibold"}>Time off for</legend>
            <div className="mt-2 flex flex-col gap-3">
              <RadioCard name="kind" value="days" checked={!times} onChange={() => setTimes(false)}>
                <span className="font-semibold">Whole days</span>
              </RadioCard>
              <RadioCard name="kind" value="times" checked={times} onChange={() => setTimes(true)}>
                <span className="font-semibold">Start and end times</span>
              </RadioCard>
            </div>
          </fieldset>
          <Field
            name="fromDate"
            label="From date"
            hint={adding ? undefined : "For example, January 8, 2027."}
            autoComplete="off"
            error={errors.fromDate}
          />
          <Field
            name="toDate"
            label="To date"
            hint={adding ? undefined : "Same day is fine."}
            autoComplete="off"
            error={errors.toDate}
          />
          {times ? (
            <>
              <Field
                name="fromTime"
                label="Start time"
                hint="On the first day, like 2:00 pm."
                autoComplete="off"
                error={errors.fromTime}
              />
              <Field
                name="toTime"
                label="End time"
                hint="On the last day, like 6:00 pm."
                autoComplete="off"
                error={errors.toTime}
              />
            </>
          ) : null}
          <Field
            name="note"
            label="Note"
            labelNote="(optional)"
            hint={adding ? "Up to 100 characters." : "Up to 100 characters. Only the owner sees it."}
            autoComplete="off"
            error={errors.note}
          />
          <div ref={affectedBox} tabIndex={-1} className="flex flex-col gap-4 outline-none empty:hidden">
            {affected ? (
              <>
                <h2>{affectedTitle(affected.length)}</h2>
                <AffectedList affected={affected} />
                <p className="text-muted">{NOTHING_CANCELLED}</p>
              </>
            ) : null}
          </div>
          <Actions>
            <Button type="submit" disabled={!ready || sending}>
              {adding
                ? sending
                  ? "Adding time off…"
                  : "Add time off"
                : sending
                  ? "Sending request…"
                  : "Send request"}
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

function Done({
  sent,
  adding,
  barberName,
  approved,
}: {
  sent: Sent;
  adding: boolean;
  barberName: string;
  /** A barber can ask again for dates the owner has approved already. */
  approved: boolean;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);
  const from = formatDayHeading(sent.fromDate);
  const to = formatDayHeading(sent.toDate);
  return (
    <Screen>
      <Heading icon={<CheckIcon className="size-9" />} headingRef={headingRef}>
        {adding ? "Time off added" : approved ? "Already approved" : "Request sent"}
      </Heading>
      {adding ? (
        <>
          <p>
            {barberName} is off {from === to ? `on ${from}` : `from ${from} to ${to}`}
            {sent.fromTime ? `, ${clock(sent.fromTime)} to ${clock(sent.toTime!)}` : ""}. It is approved.
          </p>
          <p className="text-muted">
            Customers with a booking at those times are offered another barber, or asked to pick another
            time.
          </p>
        </>
      ) : (
        <>
          <p>
            {approved
              ? "You have this time off already. Only the owner can remove it."
              : "The owner will review it. You can withdraw it until then."}
          </p>
          <Facts
            rows={[
              ["From", from],
              ["To", to],
              [
                "Time",
                sent.fromTime
                  ? `${clock(sent.fromTime)} – ${clock(sent.toTime!)}`
                  : from === to
                    ? "Whole day"
                    : "Whole days",
              ],
              ["Status", approved ? "Approved" : "Pending"],
            ]}
          />
        </>
      )}
      <Actions>
        <a href={adding ? "/staff/time-off/requests" : "/staff/time-off"} className={buttonClass("primary")}>
          {adding ? "See time off requests" : "See my time off"}
        </a>
        <a href="/staff" className={buttonClass("secondary")}>
          Back to staff home
        </a>
      </Actions>
    </Screen>
  );
}

/** "14:00" as "2:00 pm". A wall time, so no zone is involved. */
function clock(value: string): string {
  const [hour, minute] = value.split(":").map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "am" : "pm"}`;
}
