"use client";

import { useRef, useState, type FormEvent } from "react";
import { formatHours, formatPrice, formatTime } from "@/booking/display";
import { parseClockText } from "@/booking/form-text";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClass } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { ErrorIcon } from "@/components/ui/icons";
import { RadioCard } from "@/components/ui/radio-card";
import { useFocusOn, useReady } from "../../_components/client-parts";
import { addWalkInAction } from "../../_actions/schedule-actions";
import { Actions, BackLink, Screen, Title } from "../../_components/staff-parts";

type Result = Awaited<ReturnType<typeof addWalkInAction>>;
type Errors = { service?: string; time?: string; name?: string };

export function WalkInForm({
  barberId,
  barberName,
  weekday,
  hours,
  services,
  defaultTime,
  back,
}: {
  barberId: string;
  barberName: string;
  weekday: string;
  hours: { start: string; end: string }[];
  services: { id: string; name: string; durationMinutes: number; priceCents: number }[];
  defaultTime: string;
  back: string;
}) {
  const ready = useReady();
  const form = useRef<HTMLFormElement>(null);
  // One per form, so a double tap adds one walk-in.
  const submissionId = useRef<string>(null);
  const [sending, setSending] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [result, setResult] = useState<Result | null>(null);
  const alertBox = useFocusOn<HTMLDivElement>(result && !result.ok ? result : null);

  async function save(confirmed: boolean) {
    if (!form.current) return;
    const data = new FormData(form.current);
    const serviceId = data.get("serviceId");
    const time = parseClockText(String(data.get("time")));
    const name = String(data.get("name")).trim();
    const found: Errors = {
      service: serviceId ? undefined : "Choose a service.",
      time: time ? undefined : "Enter a time like 10:45 am.",
      name: name.length > 80 ? "Use 80 characters or fewer." : undefined,
    };
    setErrors(found);
    setResult(null);
    if (found.service || found.time || found.name) return;
    setSending(true);
    let answer: Result;
    try {
      submissionId.current ??= crypto.randomUUID();
      answer = await addWalkInAction({
        barberId,
        serviceId,
        time,
        name,
        submissionId: submissionId.current,
        confirmed,
      });
    } catch {
      answer = { ok: false, reason: "error" };
    }
    if (answer.ok) return window.location.assign(back);
    setSending(false);
    setResult(answer);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save(false);
  }

  return (
    <Screen>
      <BackLink href={back}>Day view</BackLink>
      <Title eyebrow={`Today · ${barberName}`} intro={`For ${barberName}, today.`}>
        Add walk-in
      </Title>
      <div ref={alertBox} tabIndex={-1} className="outline-none empty:hidden">
        {!result || result.ok ? null : result.reason === "taken" ? (
          <Alert tone="warning" role="alert" title="That time is taken">
            {result.busy
              ? `${barberName} already has an appointment from ${formatTime(result.busy.startsAt)} to ${formatTime(result.busy.endsAt)}. `
              : `${barberName} already has an appointment then. `}
            Pick another time.
          </Alert>
        ) : result.reason === "already_added" ? (
          <Alert tone="warning" role="alert" title="This walk-in was already added">
            It is saved from {formatTime(result.saved.startsAt)} to {formatTime(result.saved.endsAt)}, without
            your later changes. Check the day view.
          </Alert>
        ) : result.reason === "confirm" ? (
          <Alert
            tone="warning"
            role="alert"
            title={result.outsideHours ? "This is outside working hours" : "This is during time off"}
            actions={
              <Button variant="secondary" disabled={sending} onClick={() => void save(true)}>
                Save anyway
              </Button>
            }
          >
            {result.outsideHours
              ? hours.length > 0
                ? `${barberName} works ${formatHours(hours)} on ${weekday}. `
                : `${barberName} is not working on ${weekday}. `
              : null}
            {result.timeOff
              ? `${barberName} has time off from ${formatTime(result.timeOff.startsAt)} to ${formatTime(result.timeOff.endsAt)}. `
              : null}
            You can still save it.
          </Alert>
        ) : result.reason === "unavailable" ? (
          <Alert tone="warning" role="alert" title="This can't be booked">
            {barberName} or that service is no longer offered.
          </Alert>
        ) : (
          <Alert tone="danger" role="alert" title="Something went wrong">
            The walk-in was not added. Try again.
          </Alert>
        )}
      </div>
      <form
        ref={form}
        method="post"
        noValidate
        onSubmit={submit}
        // A warning, and its "Save anyway", belong to what was in the form.
        onChange={() => setResult(null)}
      >
        {/* No edits while it is being saved: the answer is about what was sent. */}
        <fieldset disabled={sending} className="flex min-w-0 flex-col gap-5">
          <fieldset aria-describedby={errors.service ? "service-error" : undefined}>
            <legend className="font-semibold">Service</legend>
            <div className="mt-2 flex flex-col gap-3">
              {services.map((service) => (
                <RadioCard key={service.id} name="serviceId" value={service.id}>
                  <span className="block font-semibold">{service.name}</span>
                  <span className="block text-sm leading-5 text-muted">
                    {service.durationMinutes} min · {formatPrice(service.priceCents)}
                  </span>
                </RadioCard>
              ))}
            </div>
            {errors.service ? (
              <p id="service-error" className="mt-2 flex gap-2 text-sm leading-5 font-semibold text-danger">
                <ErrorIcon className="size-5 shrink-0" />
                <span>{errors.service}</span>
              </p>
            ) : null}
          </fieldset>
          <Field
            name="time"
            label="Start time"
            hint="Today. Write it like 10:45 am."
            defaultValue={defaultTime}
            autoComplete="off"
            error={errors.time}
          />
          <Field
            name="name"
            label="Name"
            labelNote="(optional)"
            hint="Up to 80 characters."
            autoComplete="off"
            error={errors.name}
          />
          <Actions>
            <Button type="submit" disabled={!ready || sending}>
              {sending ? "Adding walk-in…" : "Add walk-in"}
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
