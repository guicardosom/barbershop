/* eslint-disable @next/next/no-html-link-for-pages -- staff links are full page loads (D-91) */
import type { Metadata } from "next";
import { Suspense } from "react";
import { requireOwner } from "@/auth/require";
import { describeTimeOff } from "@/booking/display";
import { listApprovedTimeOff, listPendingRequests } from "@/booking/time-off";
import { Alert } from "@/components/ui/alert";
import { buttonClass } from "@/components/ui/button";
import { getDb } from "@/db";
import { BackLink, Loading, Screen, Title } from "../../_components/staff-parts";
import { TimeOffCard } from "../parts";
import { RemoveButton } from "../remove-button";

export const metadata: Metadata = {
  title: "Time off requests",
  robots: { index: false, follow: false },
};

export default function RequestsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Requests />
    </Suspense>
  );
}

async function Requests() {
  await requireOwner();
  const db = getDb();
  const now = new Date();
  const pending = await listPendingRequests(db, now);
  const approved = await listApprovedTimeOff(db, now);

  return (
    <Screen>
      <BackLink href="/staff">Staff home</BackLink>
      <Title eyebrow="Owner">Time off requests</Title>
      <a href="/staff/time-off/add" className={buttonClass("secondary")}>
        Add time off for a barber
      </a>
      <h2>Waiting for review</h2>
      {pending.length === 0 ? (
        <Alert tone="info" title="No requests waiting">
          New requests show here.
        </Alert>
      ) : (
        <ul className="flex flex-col gap-3">
          {pending.map((entry) => (
            <TimeOffCard
              key={entry.id}
              barberName={entry.barberName}
              startsAt={entry.startsAt}
              endsAt={entry.endsAt}
              status="pending"
            >
              <a
                href={`/staff/time-off/${entry.id}`}
                aria-label={`Review request from ${entry.barberName}, ${describeTimeOff(entry.startsAt, entry.endsAt).days}`}
                className={buttonClass("primary")}
              >
                Review request
              </a>
            </TimeOffCard>
          ))}
        </ul>
      )}
      {approved.length > 0 ? (
        <>
          <h2>Approved</h2>
          <ul className="flex flex-col gap-3">
            {approved.map((entry) => (
              <TimeOffCard
                key={entry.id}
                barberName={entry.barberName}
                startsAt={entry.startsAt}
                endsAt={entry.endsAt}
                status="approved"
              >
                <RemoveButton
                  timeOffId={entry.id}
                  label="Remove"
                  description={`${entry.barberName}, ${describeTimeOff(entry.startsAt, entry.endsAt).days}`}
                />
              </TimeOffCard>
            ))}
          </ul>
        </>
      ) : null}
    </Screen>
  );
}
