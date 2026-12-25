"use client";

import { useEffect, useRef, useState } from "react";
import type { UpcomingAppointment } from "@/auth/accounts";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClass } from "@/components/ui/button";
import { deleteAccountAction } from "../../../actions";
import { useFocusOn, useReady } from "../../../client-parts";
import { Actions, BackLink, Screen, Title } from "../../../staff-parts";
import { AppointmentList, upcomingTitle } from "../appointment-list";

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
            The account may not have been deleted. Go back to staff accounts to check.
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
          <Alert tone="warning" title={upcomingTitle(count)}>
            Contact each customer and move or cancel the booking by hand.
          </Alert>
          <AppointmentList appointments={upcoming} />
        </>
      )}
      <a href="/staff/accounts" className={buttonClass("primary")}>
        Back to staff accounts
      </a>
    </Screen>
  );
}
