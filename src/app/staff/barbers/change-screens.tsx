"use client";

/* eslint-disable @next/next/no-html-link-for-pages -- staff links are full page loads (D-91) */
// Shared by deactivating, services and hours: what is affected before saving
// (D-99), and who was emailed after.
import type { ReactNode } from "react";
import type { Affected } from "@/booking/needs-barber";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClass } from "@/components/ui/button";
import { ChevronLeftIcon } from "@/components/ui/icons";
import { useFocusOn } from "../client-parts";
import { Done } from "../owner-client-parts";
import { BookingCard, SaveFailed, WillBeOffered, emailedTitle, needTitle } from "../owner-parts";
import { Actions, Screen, Title } from "../staff-parts";

export function ConfirmChange({
  barberName,
  title,
  intro,
  affected,
  changed,
  failed,
  ready,
  sending,
  onSave,
  onBack,
}: {
  barberName: string;
  title: string;
  intro: ReactNode;
  affected: Affected[];
  /** Set when the list differs from the one shown before. */
  changed: object | null;
  failed: { lost: boolean } | null;
  ready: boolean;
  sending: boolean;
  onSave: () => void;
  onBack: () => void;
}) {
  const alertBox = useFocusOn<HTMLDivElement>(failed ?? changed);
  return (
    <Screen>
      <div>
        <Button variant="text" onClick={onBack} disabled={sending} className="-ml-1">
          <ChevronLeftIcon className="size-5" />
          {barberName}
        </Button>
      </div>
      <Title eyebrow="Owner" intro={intro}>
        {title}
      </Title>
      <div ref={alertBox} tabIndex={-1} className="flex flex-col gap-3 outline-none empty:hidden">
        {failed ? <SaveFailed what="save the change" lost={failed.lost} /> : null}
        {changed ? (
          <Alert tone="warning" role="alert" title="The list changed">
            Bookings were added or moved since you opened this page. Nothing was saved. Please review the list
            again.
          </Alert>
        ) : null}
      </div>
      <h2>{needTitle(affected.length)}</h2>
      <p className="text-muted">
        Nothing is cancelled. Each customer is emailed and chooses by their private link: take the offered
        barber, pick another time, or cancel.
      </p>
      <ul className="flex flex-col gap-3">
        {affected.map((booking) => (
          <BookingCard
            key={booking.id}
            startsAt={booking.startsAt}
            detail={[booking.serviceName, booking.customerName].filter(Boolean).join(" · ")}
            phone={booking.phone}
          >
            <WillBeOffered name={booking.replacement?.name} cancelOnly={booking.cancelOnly} />
          </BookingCard>
        ))}
      </ul>
      <Actions>
        <Button onClick={onSave} disabled={!ready || sending}>
          {sending ? "Saving…" : "Save and email them"}
        </Button>
        <Button variant="secondary" onClick={onBack} disabled={sending}>
          Go back
        </Button>
      </Actions>
    </Screen>
  );
}

const names = new Intl.ListFormat("en", { type: "conjunction" });

export function ChangeSaved({ what, affected }: { what: string; affected: Affected[] }) {
  const stuck = affected.filter((a) => !a.replacement);
  const ask = stuck.some((a) => a.cancelOnly) ? "cancel or call the shop" : "pick another time";
  const one = stuck.length === 1;
  return (
    <Done title="Saved">
      <p>
        {what}{" "}
        {affected.length === 0
          ? "No emails were sent because no bookings are affected."
          : `${emailedTitle(affected.length)}.`}
      </p>
      {stuck.length > 0 ? (
        <Alert tone="warning" title={one ? "1 booking has no free barber" : `${stuck.length} bookings have no free barber`}>
          {names.format(stuck.map((a) => a.customerName ?? "A customer"))} {one ? "was" : "were"} emailed and
          asked to {ask}. You can see {one ? "the booking" : "the bookings"} on the day view until
          they answer.
        </Alert>
      ) : null}
      <Actions>
        <a href="/staff/barbers" className={buttonClass("primary")}>
          Back to barbers
        </a>
        {affected.length > 0 ? (
          <a href="/staff/day" className={buttonClass("secondary")}>
            See the day view
          </a>
        ) : null}
      </Actions>
    </Done>
  );
}
