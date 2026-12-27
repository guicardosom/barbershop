import type { Metadata } from "next";
import { Suspense } from "react";
import { getDb } from "@/db";
import { listBarberAccounts, upcomingAppointments } from "@/auth/accounts";
import { requireOwner } from "@/auth/require";
import { buttonClass } from "@/components/ui/button";
import { BackLink, Loading, Screen, Title } from "../_components/staff-parts";

export const metadata: Metadata = {
  title: "Staff accounts",
  robots: { index: false, follow: false },
};

export default function AccountsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Accounts />
    </Suspense>
  );
}

async function Accounts() {
  await requireOwner();
  const db = getDb();
  const now = new Date();
  // Active barbers first. The sort is stable, so each group stays in name order.
  const accounts = (await listBarberAccounts(db)).toSorted((a, b) => Number(b.active) - Number(a.active));
  // For a barber whose login was removed: what is still booked with them.
  const barbers = await Promise.all(
    accounts.map(async (barber) => ({
      ...barber,
      stillBooked:
        barber.userId || barber.active ? 0 : (await upcomingAppointments(db, barber.barberId, now)).length,
    })),
  );

  return (
    <Screen>
      <BackLink href="/staff">Staff home</BackLink>
      <Title eyebrow="Owner" intro="One login for each barber.">
        Staff accounts
      </Title>
      <ul className="flex flex-col gap-3">
        {barbers.map((barber) => {
          const base = `/staff/accounts/${barber.barberId}`;
          return (
            <li
              key={barber.barberId}
              className={`flex flex-col gap-4 rounded-card border border-line bg-cream p-4 ${
                barber.userId || barber.stillBooked ? "" : "md:flex-row md:items-center md:justify-between"
              }`}
            >
              <div className="min-w-0">
                <h2 className="font-body text-base font-semibold leading-6">{barber.name}</h2>
                <p className="text-muted break-words">{barber.email ?? "No login yet"}</p>
                {barber.role === "owner" ? <p className="text-muted">Owner account</p> : null}
              </div>
              {!barber.userId ? (
                <div className="flex flex-col gap-3 md:flex-row">
                  {barber.stillBooked ? (
                    <a
                      href={`${base}/upcoming`}
                      aria-label={`See appointments for ${barber.name}`}
                      className={buttonClass("secondary")}
                    >
                      See appointments ({barber.stillBooked})
                    </a>
                  ) : null}
                  <a
                    href={`${base}/create`}
                    aria-label={`Create account for ${barber.name}`}
                    className={buttonClass("primary", barber.stillBooked ? "" : "md:w-auto md:px-10")}
                  >
                    Create account
                  </a>
                </div>
              ) : barber.role === "barber" ? (
                <div className="flex flex-col gap-3 md:flex-row">
                  <a
                    href={`${base}/reset`}
                    aria-label={`Reset password for ${barber.name}`}
                    className={buttonClass("secondary")}
                  >
                    Reset password
                  </a>
                  <a
                    href={`${base}/delete`}
                    aria-label={`Delete account for ${barber.name}`}
                    className={buttonClass("secondary")}
                  >
                    Delete account
                  </a>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Screen>
  );
}
