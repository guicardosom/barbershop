/* eslint-disable @next/next/no-html-link-for-pages -- staff links are full page loads (D-91) */
import type { Metadata } from "next";
import { Suspense } from "react";
import { requireOwner } from "@/auth/require";
import { buttonClass } from "@/components/ui/button";
import { getDb } from "@/db";
import { listBarbers } from "@/owner/barbers";
import { ActiveMark } from "../_components/owner-parts";
import { BackLink, Loading, Screen, Title } from "../_components/staff-parts";

export const metadata: Metadata = {
  title: "Barbers",
  robots: { index: false, follow: false },
};

export default function BarbersPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Barbers />
    </Suspense>
  );
}

async function Barbers() {
  await requireOwner();
  const barbers = await listBarbers(getDb());

  return (
    <Screen>
      <BackLink href="/staff">Staff home</BackLink>
      <Title eyebrow="Owner" intro="Who can be booked. Logins are made on Staff accounts.">
        Barbers
      </Title>
      <a href="/staff/barbers/new" className={buttonClass("primary")}>
        Add barber
      </a>
      <ul className="flex flex-col gap-3">
        {barbers.map((barber) => (
          <li
            key={barber.id}
            className={`flex flex-col gap-3 rounded-card border border-line p-4 ${barber.active ? "bg-cream" : "bg-sand"}`}
          >
            <h2 className="text-xl leading-7 break-words">{barber.name}</h2>
            <ActiveMark active={barber.active} />
            <a href={`/staff/barbers/${barber.id}`} className={buttonClass("secondary")}>
              Manage<span className="sr-only"> {barber.name}</span>
            </a>
          </li>
        ))}
      </ul>
    </Screen>
  );
}
