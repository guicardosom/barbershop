"use client";

import { useEffect, useRef, useState } from "react";
import type { UpcomingAppointment } from "@/auth/accounts";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClass } from "@/components/ui/button";
import { CheckIcon, InfoIcon } from "@/components/ui/icons";
import type { DeletePreview } from "@/owner/delete-preview";
import { deleteAccountAction, type DeleteOutcome } from "../../../_actions/actions";
import { useFocusOn, useReady } from "../../../_components/client-parts";
import { BookingCard, WillBeOffered, emailedTitle } from "../../../_components/owner-parts";
import { Actions, BackLink, Screen, Title } from "../../../_components/staff-parts";

export function DeleteForm({
  name,
  userId,
  preview: first,
}: {
  name: string;
  userId: string;
  preview: DeletePreview;
}) {
  const ready = useReady();
  const [sending, setSending] = useState(false);
  const [preview, setPreview] = useState(first);
  const [result, setResult] = useState<DeleteOutcome | null>(null);
  const alertBox = useFocusOn<HTMLDivElement>(result && result.status !== "deleted" ? result : null);
  const { upcoming, offers } = preview;

  async function remove() {
    setSending(true);
    setResult(null);
    try {
      const answer = await deleteAccountAction({ userId, seen: offers.map((o) => o.id) });
      if (answer.status === "confirm") setPreview(answer.preview);
      setResult(answer);
    } catch {
      setResult({ status: "error" });
    }
    setSending(false);
  }

  if (result?.status === "deleted") {
    return <Deleted name={name} emailed={result.affected} upcoming={result.upcoming} />;
  }

  return (
    <Screen>
      <BackLink href="/staff/accounts">Staff accounts</BackLink>
      <Title eyebrow="Owner">Delete {name}&apos;s account?</Title>
      <Alert tone="warning" title="This can't be undone">
        {name}&apos;s login is removed for good, and {name} is hidden from online booking. Past appointments
        are kept.
      </Alert>
      <div ref={alertBox} tabIndex={-1} className="outline-none empty:hidden">
        {result?.status === "error" ? (
          <Alert tone="danger" role="alert" title="Something went wrong">
            The account may not have been deleted. Go back to staff accounts to check.
          </Alert>
        ) : result?.status === "not_found" ? (
          <Alert tone="warning" role="alert" title="This has changed">
            {name} no longer has this account. Go back to staff accounts.
          </Alert>
        ) : result?.status === "confirm" ? (
          <Alert tone="warning" role="alert" title="The list changed">
            Bookings were added or moved since you opened this page. Nothing was deleted. Please review the list
            again.
          </Alert>
        ) : null}
      </div>
      {upcoming.length === 0 ? (
        <Alert tone="info" title="No upcoming bookings">
          No emails will be sent.
        </Alert>
      ) : (
        <>
          <h2>{upcoming.length === 1 ? "1 upcoming booking" : `${upcoming.length} upcoming bookings`}</h2>
          <p className="text-muted">
            Nothing is cancelled. Each online customer is emailed and chooses by their private link. Walk-ins get
            no email: you handle those by hand.
          </p>
          <ul className="flex flex-col gap-3">
            {upcoming.map((appointment) => {
              const offer = offers.find((o) => o.id === appointment.id);
              return (
                <BookingCard
                  key={appointment.id}
                  startsAt={new Date(appointment.startsAt)}
                  detail={detail(appointment)}
                  phone={appointment.walkIn ? undefined : appointment.phone}
                >
                  {appointment.walkIn ? (
                    <WalkInMark />
                  ) : offer ? (
                    <WillBeOffered name={offer.replacement?.name} cancelOnly={offer.cancelOnly} />
                  ) : (
                    <p className="flex items-center gap-2">
                      <InfoIcon className="size-5 shrink-0 text-pine" />
                      Already asked to choose a new barber
                    </p>
                  )}
                </BookingCard>
              );
            })}
          </ul>
        </>
      )}
      <Actions>
        <a href="/staff/accounts" className={buttonClass("primary")}>
          Keep account
        </a>
        <Button variant="secondary" onClick={remove} disabled={!ready || sending}>
          {sending
            ? "Deleting account…"
            : offers.length > 0
              ? "Yes, delete and email customers"
              : "Yes, delete account"}
        </Button>
      </Actions>
    </Screen>
  );
}

const detail = (a: UpcomingAppointment) =>
  [a.serviceName, a.customerName, a.walkIn ? "Walk-in" : null].filter(Boolean).join(" · ");

function WalkInMark() {
  return (
    <p className="flex items-center gap-2">
      <InfoIcon className="size-5 shrink-0 text-pine" />
      <span>
        <strong>Walk-in.</strong> No email is sent.
      </span>
    </p>
  );
}

function Deleted({
  name,
  emailed,
  upcoming,
}: {
  name: string;
  emailed: DeletePreview["offers"];
  upcoming: UpcomingAppointment[];
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);
  const walkIns = upcoming.filter((a) => a.walkIn);

  return (
    <Screen>
      <Title
        eyebrow="Owner"
        intro={`${name} can no longer sign in and is hidden from online booking.`}
        headingRef={headingRef}
      >
        Account deleted
      </Title>
      {emailed.length > 0 ? (
        <>
          <Alert tone="info" title={emailedTitle(emailed.length)}>
            Each can take the offered barber, pick another time, or cancel by their private link.
          </Alert>
          <ul className="flex flex-col gap-3">
            {emailed.map((offer) => (
              <BookingCard
                key={offer.id}
                startsAt={new Date(offer.startsAt)}
                detail={[offer.serviceName, offer.customerName].filter(Boolean).join(" · ")}
              >
                <p className="flex items-center gap-2">
                  <CheckIcon className="size-5 shrink-0 text-pine" />
                  Emailed:{" "}
                  {offer.replacement
                    ? `${offer.replacement.name} is offered`
                    : offer.cancelOnly
                      ? "can only cancel"
                      : "asked to pick another time"}
                </p>
              </BookingCard>
            ))}
          </ul>
        </>
      ) : walkIns.length === 0 ? (
        <Alert tone="info" title="No one was emailed">
          {upcoming.length === 0
            ? `${name} had no upcoming bookings, so there is nothing left to handle.`
            : "Customers with a booking here were already asked to choose."}
        </Alert>
      ) : null}
      {walkIns.length > 0 ? (
        <>
          <Alert
            tone="warning"
            title={walkIns.length === 1 ? "1 booking is left for you" : `${walkIns.length} bookings are left for you`}
          >
            Walk-ins get no email. Handle {walkIns.length === 1 ? "this one" : "these"} by hand.
          </Alert>
          <ul className="flex flex-col gap-3">
            {walkIns.map((appointment) => (
              <BookingCard key={appointment.id} startsAt={new Date(appointment.startsAt)} detail={detail(appointment)}>
                <WalkInMark />
              </BookingCard>
            ))}
          </ul>
        </>
      ) : null}
      <a href="/staff/accounts" className={buttonClass("primary")}>
        Back to staff accounts
      </a>
    </Screen>
  );
}
