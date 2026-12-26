"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClass } from "@/components/ui/button";
import { useFocusOn } from "../../../client-parts";
import { setServiceActiveAction } from "../../../owner-actions";
import { Done, useSend } from "../../../owner-client-parts";
import { Note, SaveFailed } from "../../../owner-parts";
import { Actions, BackLink, Screen, Title } from "../../../staff-parts";

type Service = { id: string; name: string; active: boolean; upcoming: number };

const bookings = (count: number) => (count === 1 ? "1 upcoming booking" : `${count} upcoming bookings`);

/** Deactivates an active service, or brings back an inactive one. */
export function StatusForm({ service }: { service: Service }) {
  const { ready, sending, send } = useSend();
  const [failed, setFailed] = useState<{ lost: boolean } | null>(null);
  const [done, setDone] = useState(false);
  const alertBox = useFocusOn<HTMLDivElement>(failed);
  const { id, name, active, upcoming } = service;

  async function save() {
    setFailed(null);
    const result = await send(() => setServiceActiveAction({ serviceId: id, active: !active }));
    if (result.ok) setDone(true);
    else setFailed({ lost: result.reason === "lost" });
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
        {failed ? <SaveFailed what={`${active ? "deactivate" : "reactivate"} the service`} lost={failed.lost} /> : null}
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
