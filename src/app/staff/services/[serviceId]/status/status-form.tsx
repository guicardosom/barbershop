"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClass } from "@/components/ui/button";
import { useFocusOn } from "../../../_components/client-parts";
import { setServiceActiveAction } from "../../../_actions/owner-actions";
import { Done, useSend } from "../../../_components/owner-client-parts";
import { Note, SaveFailed } from "../../../_components/owner-parts";
import { Actions, BackLink, Screen, Title } from "../../../_components/staff-parts";

type Service = { id: string; name: string; active: boolean; upcoming: number };

const bookings = (count: number) => (count === 1 ? "1 upcoming booking" : `${count} upcoming bookings`);

/** Deactivates an active service, or brings back an inactive one. */
export function StatusForm({ service }: { service: Service }) {
  const { ready, sending, send } = useSend();
  const [failed, setFailed] = useState<object | null>(null);
  const [done, setDone] = useState(false);
  const alertBox = useFocusOn<HTMLDivElement>(failed);
  const { id, name, active, upcoming } = service;

  async function save() {
    setFailed(null);
    const result = await send(() => setServiceActiveAction({ serviceId: id, active: !active }));
    if (result.ok) setDone(true);
    else setFailed({});
  }

  if (done) {
    return (
      <Done title={active ? "Service deactivated" : "Service reactivated"}>
        <p>
          {!active
            ? `${name} can be booked online again.`
            : upcoming === 0
              ? `${name} is hidden from online booking. There were no upcoming bookings.`
              : `${name} is hidden from online booking. ${bookings(upcoming)} ${upcoming === 1 ? "stays" : "stay"}. No emails were sent.`}
        </p>
        <a href="/staff/services" className={buttonClass("primary")}>
          Back to services
        </a>
      </Done>
    );
  }

  return (
    <Screen>
      <BackLink href="/staff/services">Services</BackLink>
      <Title
        eyebrow="Owner"
        intro={active ? "It is hidden from online booking." : "Customers can book it online again."}
      >
        {active ? "Deactivate" : "Reactivate"} {name}?
      </Title>
      <div ref={alertBox} tabIndex={-1} className="outline-none empty:hidden">
        {failed ? <SaveFailed /> : null}
      </div>
      {!active ? (
        <Note>Barbers who did this service before still do it.</Note>
      ) : upcoming === 0 ? (
        <Alert tone="info" title="No upcoming bookings">
          Nothing is booked for this service, so nobody is affected. No emails are sent.
        </Alert>
      ) : (
        <Alert tone="warning" title={`${bookings(upcoming)} ${upcoming === 1 ? "stays" : "stay"}`}>
          No emails are sent. Those customers can keep their booking or cancel it online, but they can&apos;t
          reschedule it.
        </Alert>
      )}
      <Actions>
        {active ? (
          <>
            <a href="/staff/services" className={buttonClass("primary")}>
              Keep service
            </a>
            <Button variant="secondary" onClick={save} disabled={!ready || sending}>
              {sending ? "Deactivating…" : "Deactivate"}
            </Button>
          </>
        ) : (
          <>
            <Button onClick={save} disabled={!ready || sending}>
              {sending ? "Reactivating…" : "Reactivate"}
            </Button>
            <a href="/staff/services" className={buttonClass("secondary")}>
              Cancel
            </a>
          </>
        )}
      </Actions>
    </Screen>
  );
}
