import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db";
import { upcomingAppointments } from "@/auth/accounts";
import { Alert } from "@/components/ui/alert";
import { BackLink, Loading, Screen, Title } from "../../../_components/staff-parts";
import { AppointmentList, upcomingTitle } from "../appointment-list";
import { loadBarber } from "../load-barber";

export const metadata: Metadata = {
  title: "Upcoming appointments",
  robots: { index: false, follow: false },
};

type Props = PageProps<"/staff/accounts/[barberId]/upcoming">;

export default function UpcomingPage({ params }: Props) {
  return (
    <Suspense fallback={<Loading />}>
      <Upcoming params={params} />
    </Suspense>
  );
}

// The list from the "Account deleted" screen, to come back to.
async function Upcoming({ params }: Pick<Props, "params">) {
  const barber = await loadBarber(params);
  if (barber.userId || barber.active) redirect("/staff/accounts");
  const appointments = await upcomingAppointments(getDb(), barber.barberId, new Date());

  return (
    <Screen>
      <BackLink href="/staff/accounts">Staff accounts</BackLink>
      <Title eyebrow="Owner" intro={`${barber.name} is hidden from online booking.`}>
        {barber.name}&apos;s appointments
      </Title>
      {appointments.length === 0 ? (
        <Alert tone="info" title="No upcoming appointments">
          {barber.name} has nothing booked ahead.
        </Alert>
      ) : (
        <>
          <Alert tone="warning" title={upcomingTitle(appointments.length)}>
            Online customers can choose another barber by their private link. Walk-ins you handle by hand.
          </Alert>
          <AppointmentList appointments={appointments} />
        </>
      )}
    </Screen>
  );
}
