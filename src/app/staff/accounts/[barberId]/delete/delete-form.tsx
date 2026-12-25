"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { UpcomingAppointment } from "@/auth/accounts";
import { formatDayHeadingAt, formatTimeRange } from "@/booking/display";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClass } from "@/components/ui/button";
import { deleteAccountAction } from "../../../actions";
import { useFocusOn, useReady } from "../../../client-parts";
import { Actions, BackLink, Screen, Title } from "../../../staff-parts";

type Result = Awaited<ReturnType<typeof deleteAccountAction>>;

export function DeleteForm({ name, userId }: { name: string; userId: string }) {
  const ready = useReady();
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const alertBox = useFocusOn<HTMLDivElement>(result && result.status !== "deleted");

  async function remove() {
    setSending(true);
    setResult(null);
    try {
      setResult(await deleteAccountAction(userId));
    } catch {
      setResult({ status: "error" });
    }
    setSending(false);
  }

  if (result?.status === "deleted") return <Deleted name={name} upcoming={result.upcoming} />;

  return (
    <Screen>
      <BackLink href="/staff/accounts">Staff accounts</BackLink>
      <Title eyebrow="Owner">Delete {name}&apos;s account?</Title>
      <div ref={alertBox} tabIndex={-1} className="outline-none empty:hidden">
        {result?.status === "error" ? (
          <Alert tone="danger" role="alert" title="Something went wrong">
            The account was not deleted. Try again in a moment.
          </Alert>
        ) : result?.status === "not_found" ? (
          <Alert tone="warning" role="alert" title="This has changed">
            {name} no longer has this account. Go back to staff accounts.
          </Alert>
        ) : null}
      </div>
      <Alert tone="warning" title="This can't be undone">
        {name}&apos;s login is removed for good, and {name} is hidden from online booking. Past appointments
        are kept.
      </Alert>
      <Actions>
        <a href="/staff/accounts" className={buttonClass("primary")}>
          Keep account
        </a>
        <Button variant="secondary" onClick={remove} disabled={!ready || sending}>
          {sending ? "Deleting account…" : "Yes, delete account"}
        </Button>
      </Actions>
    </Screen>
  );
}

function Deleted({ name, upcoming }: { name: string; upcoming: UpcomingAppointment[] }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);
  const count = upcoming.length;

  return (
    <Screen>
      <Title eyebrow="Owner" intro={`${name} can no longer sign in and is hidden from online booking.`} headingRef={headingRef}>
        Account deleted
      </Title>
      {count === 0 ? (
        <Alert tone="info" title="No upcoming appointments">
          {name} has nothing booked ahead, so there is nothing else to do.
        </Alert>
      ) : (
        <>
          <Alert
            tone="warning"
            title={count === 1 ? "1 upcoming appointment is still booked" : `${count} upcoming appointments are still booked`}
          >
            Contact each customer and move or cancel the booking by hand.
          </Alert>
          <ul className="flex flex-col gap-3">
            {upcoming.map((appointment) => (
              <Appointment key={appointment.id} appointment={appointment} />
            ))}
          </ul>
        </>
      )}
      <a href="/staff/accounts" className={buttonClass("primary")}>
        Back to staff accounts
      </a>
    </Screen>
  );
}

const link = "inline-flex min-h-11 items-center font-semibold text-pine underline underline-offset-4 break-all";

function Appointment({ appointment }: { appointment: UpcomingAppointment }) {
  const id = useId();
  const startsAt = new Date(appointment.startsAt);
  const { walkIn, customerName, phone, email, serviceName } = appointment;
  return (
    <li aria-labelledby={id} className="rounded-card border border-line bg-cream p-4">
      <h2 id={id} className="text-xl leading-7">
        {formatDayHeadingAt(startsAt)}
      </h2>
      <p className="text-muted">{formatTimeRange(startsAt, new Date(appointment.endsAt))}</p>
      <dl className="mt-2 flex flex-col gap-3">
        <Detail label="Service">{serviceName}</Detail>
        <Detail label={walkIn ? "Walk-in" : "Customer"}>{customerName ?? "Not given"}</Detail>
        {walkIn ? null : (
          <>
            <Detail label="Phone">
              {phone ? (
                <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className={link}>
                  {phone}
                </a>
              ) : (
                <span className="font-normal text-muted">Not given</span>
              )}
            </Detail>
            <Detail label="Email">
              {email ? (
                <a href={`mailto:${email}`} className={link}>
                  {email}
                </a>
              ) : (
                <span className="font-normal text-muted">Not given</span>
              )}
            </Detail>
          </>
        )}
      </dl>
    </li>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-sm leading-5 text-muted">{label}</dt>
      <dd className="font-semibold">{children}</dd>
    </div>
  );
}
