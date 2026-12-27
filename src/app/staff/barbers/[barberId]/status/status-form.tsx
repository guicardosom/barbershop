"use client";

/* eslint-disable @next/next/no-html-link-for-pages -- staff links are full page loads (D-91) */
import type { Affected } from "@/booking/needs-barber";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClass } from "@/components/ui/button";
import { useFocusOn } from "../../../_components/client-parts";
import { setBarberActiveAction } from "../../../_actions/owner-actions";
import { Done } from "../../../_components/owner-client-parts";
import { Note, SaveFailed } from "../../../_components/owner-parts";
import { Actions, BackLink, Screen, Title } from "../../../_components/staff-parts";
import { ChangeSaved, ConfirmChange } from "../../change-screens";
import { useBarberChange } from "../../use-barber-change";

/** Deactivates an active barber, or brings back an inactive one. */
export function StatusForm({
  barberId,
  name,
  active,
  affected: shown,
  booked,
}: {
  barberId: string;
  name: string;
  active: boolean;
  affected: Affected[];
  /** They have visits ahead, even if no customer needs an email. */
  booked: boolean;
}) {
  const change = useBarberChange(
    (seen) => setBarberActiveAction({ barberId, active: !active, seen }),
    shown.length > 0 ? shown : null,
  );
  const alertBox = useFocusOn<HTMLDivElement>(change.failed);
  const back = `/staff/barbers/${barberId}`;
  const intro = `${name} is hidden from online booking.`;

  if (change.saved) {
    return active ? (
      <ChangeSaved what={`${name} is now inactive.`} affected={change.saved} />
    ) : (
      <Done title="Barber reactivated">
        <p>{name} can be booked online again.</p>
        <a href="/staff/barbers" className={buttonClass("primary")}>
          Back to barbers
        </a>
      </Done>
    );
  }

  if (change.affected) {
    return (
      <ConfirmChange
        barberName={name}
        title={`Deactivate ${name}?`}
        intro={intro}
        affected={change.affected}
        changed={change.changed}
        failed={change.failed}
        ready={change.ready}
        sending={change.sending}
        onSave={change.save}
        // A full load, like every staff link (D-91).
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        onBack={() => window.location.assign(back)}
      />
    );
  }

  return (
    <Screen>
      <BackLink href={back}>{name}</BackLink>
      <Title eyebrow="Owner" intro={active ? intro : `${name} can be booked online again.`}>
        {active ? "Deactivate" : "Reactivate"} {name}?
      </Title>
      <div ref={alertBox} tabIndex={-1} className="outline-none empty:hidden">
        {change.failed ? <SaveFailed /> : null}
      </div>
      {active ? (
        <Alert tone="info" title={booked ? "No new emails" : "No upcoming bookings"}>
          {booked
            ? `${name} still has visits ahead: walk-ins, or customers already asked to choose. No emails are sent.`
            : `${name} has nothing booked ahead, so nobody is affected. No emails are sent.`}
        </Alert>
      ) : (
        <Note>Their services and weekly hours are kept.</Note>
      )}
      <Actions>
        {active ? (
          <>
            <a href={back} className={buttonClass("primary")}>
              Keep {name}
            </a>
            <Button variant="secondary" onClick={change.save} disabled={!change.ready || change.sending}>
              {change.sending ? "Saving…" : "Deactivate"}
            </Button>
          </>
        ) : (
          <>
            <Button onClick={change.save} disabled={!change.ready || change.sending}>
              {change.sending ? "Reactivating…" : "Reactivate"}
            </Button>
            <a href={back} className={buttonClass("secondary")}>
              Cancel
            </a>
          </>
        )}
      </Actions>
    </Screen>
  );
}
