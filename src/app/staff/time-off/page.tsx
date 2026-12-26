/* eslint-disable @next/next/no-html-link-for-pages -- staff links are full page loads (D-91) */
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { listBarberAccounts } from "@/auth/accounts";
import { requireStaff } from "@/auth/require";
import { describeTimeOff } from "@/booking/display";
import { listTimeOff } from "@/booking/time-off";
import { Alert } from "@/components/ui/alert";
import { buttonClass } from "@/components/ui/button";
import { getDb } from "@/db";
import { BackLink, Loading, Screen, Title } from "../_components/staff-parts";
import { TimeOffCard } from "./parts";
import { RemoveButton } from "./remove-button";

export const metadata: Metadata = {
  title: "Time off",
  robots: { index: false, follow: false },
};

export default function TimeOffPage() {
  return (
    <Suspense fallback={<Loading />}>
      <MyTimeOff />
    </Suspense>
  );
}

async function MyTimeOff() {
  const staff = await requireStaff();
  const owner = staff.role === "owner";
  // An owner who is not a barber has no time off of their own.
  if (!staff.barberId) redirect(owner ? "/staff/time-off/requests" : "/staff");
  const db = getDb();
  const list = await listTimeOff(db, staff.barberId, new Date());
  const name =
    (await listBarberAccounts(db)).find((b) => b.barberId === staff.barberId)?.name ?? staff.name;

  return (
    <Screen>
      <BackLink href="/staff">Staff home</BackLink>
      <Title eyebrow={name} intro={owner ? "Your time off." : "Your requests."}>
        Time off
      </Title>
      {owner ? (
        <a href={`/staff/time-off/add?barber=${staff.barberId}`} className={buttonClass("primary")}>
          Add time off
        </a>
      ) : (
        <a href="/staff/time-off/new" className={buttonClass("primary")}>
          Request time off
        </a>
      )}
      {list.length === 0 ? (
        <Alert tone="info" title="No time off yet">
          {owner ? "When you add time off, it shows here." : "When you request time off, it shows here."}
        </Alert>
      ) : (
        <ul className="flex flex-col gap-3">
          {list.map((entry) => {
            const description = describeTimeOff(entry.startsAt, entry.endsAt).days;
            return (
              <TimeOffCard
                key={entry.id}
                startsAt={entry.startsAt}
                endsAt={entry.endsAt}
                status={entry.status}
                statusNote={entry.status === "pending" ? "waiting for the owner" : undefined}
              >
                {entry.status === "pending" ? (
                  <RemoveButton timeOffId={entry.id} label="Withdraw request" description={description} />
                ) : owner && entry.status === "approved" ? (
                  <RemoveButton timeOffId={entry.id} label="Remove" description={description} />
                ) : null}
              </TimeOffCard>
            );
          })}
        </ul>
      )}
    </Screen>
  );
}
