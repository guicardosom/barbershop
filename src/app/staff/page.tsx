/* eslint-disable @next/next/no-html-link-for-pages -- staff links are full page loads (D-91) */
import type { Metadata } from "next";
import { Suspense } from "react";
import { requireStaff } from "@/auth/require";
import { listPendingRequests } from "@/booking/time-off";
import { Alert } from "@/components/ui/alert";
import { buttonClass } from "@/components/ui/button";
import { InfoIcon } from "@/components/ui/icons";
import { getDb } from "@/db";
import { SignOutButton } from "./sign-out-button";
import { Facts, Loading, Screen, Title } from "./staff-parts";

export const metadata: Metadata = {
  title: "Staff home",
  robots: { index: false, follow: false },
};

export default function StaffHomePage() {
  return (
    <Suspense fallback={<Loading />}>
      <StaffHome />
    </Suspense>
  );
}

async function StaffHome() {
  const staff = await requireStaff();
  const owner = staff.role === "owner";
  const noAccess = !owner && !staff.barberId;
  const waiting = owner ? (await listPendingRequests(getDb(), new Date())).length : 0;

  return (
    <Screen>
      <Title eyebrow="Shop staff">Staff home</Title>
      {noAccess ? (
        <>
          <Facts rows={[["Signed in as", staff.email]]} />
          <Alert tone="warning" title="No access yet">
            Your login is not linked to a barber. Please speak to the owner.
          </Alert>
        </>
      ) : (
        <Facts
          rows={[
            ["Name", staff.name],
            ["Role", owner ? (staff.barberId ? "Owner and barber" : "Owner") : "Barber"],
          ]}
        />
      )}
      {waiting > 0 ? (
        <div className="flex gap-3 rounded-card bg-sand p-4">
          <InfoIcon className="size-6 shrink-0 text-pine" />
          <p>
            <strong>
              {waiting} time off {waiting === 1 ? "request" : "requests"}
            </strong>{" "}
            {waiting === 1 ? "is" : "are"} waiting for you.
          </p>
        </div>
      ) : null}
      <div className="flex flex-col gap-3">
        {noAccess ? null : (
          <a href="/staff/day" className={buttonClass("primary")}>
            Day view
          </a>
        )}
        {staff.barberId ? (
          <a href="/staff/time-off" className={buttonClass("secondary")}>
            {owner ? "My time off" : "Time off"}
          </a>
        ) : null}
        {owner ? (
          <>
            <a href="/staff/time-off/requests" className={buttonClass("secondary")}>
              Time off requests
            </a>
            <a href="/staff/services" className={buttonClass("secondary")}>
              Services
            </a>
            <a href="/staff/barbers" className={buttonClass("secondary")}>
              Barbers
            </a>
            <a href="/staff/customers" className={buttonClass("secondary")}>
              Customers
            </a>
            <a href="/staff/accounts" className={buttonClass("secondary")}>
              Staff accounts
            </a>
          </>
        ) : null}
        <a href="/staff/password" className={buttonClass("secondary")}>
          Change password
        </a>
        <SignOutButton />
      </div>
    </Screen>
  );
}
