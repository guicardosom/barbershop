import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getDb } from "@/db";
import { CHANGE_CUTOFF_HOURS } from "@/booking/config";
import { getConfirmation } from "@/booking/confirmation";
import { getManagedBooking } from "@/booking/managed-booking";
import { buttonClass } from "@/components/ui/button";
import { CheckIcon } from "@/components/ui/icons";
import { SHOP } from "@/lib/shop";
import {
  Actions,
  BookingDetails,
  changeDeadline,
  Heading,
  Note,
  Screen,
  ShopBox,
} from "../../booking-parts";

// The private confirmation page. The token in the link is the only way in, so
// this page loads no third-party scripts, is not cached or indexed, and sends no
// Referer (headers in next.config.ts). An unknown token gets the same generic
// not-found page as any other missing URL. Its status is 200, on purpose: with
// Cache Components the lookup runs after the static shell is sent, so the status
// cannot change (docs/deploy.md, "Logs and private links"). The page is noindex.
export const metadata: Metadata = {
  title: "Booking confirmed",
  robots: { index: false, follow: false },
};

export default function ConfirmedPage({
  params,
  searchParams,
}: PageProps<"/book/confirmed/[token]">) {
  return (
    <Suspense fallback={<p className="px-4 py-6">Loading your booking…</p>}>
      <Confirmation params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Confirmation({
  params,
  searchParams,
}: Pick<PageProps<"/book/confirmed/[token]">, "params" | "searchParams">) {
  await connection();
  const { token } = await params;
  const booking = await getConfirmation(getDb(), token);
  if (!booking) {
    // The customer was told to save this page, so after a cancel it leads to the
    // page that says so. An unknown token still gets "not found".
    if (await getManagedBooking(getDb(), token, new Date())) redirect(`/book/manage/${token}`);
    notFound();
  }
  // Cosmetic only: the booking does not record whether "any barber" was chosen.
  const pickedForYou = (await searchParams).barber === "any";
  const lead = booking.startsAt.getTime() - new Date().getTime();
  const away = booking.barberUnavailable && lead > 0;
  const closed = !away && lead < CHANGE_CUTOFF_HOURS * 3_600_000;

  return (
    <Screen>
      <Heading icon={<CheckIcon className="size-9" />}>You&apos;re booked</Heading>
      <BookingDetails
        booking={booking}
        barberNote={pickedForYou ? "Picked for you from Any barber" : undefined}
      />
      <ShopBox />
      {/* Visitors to the demo get no email (no domain), so the page is their link. */}
      <Note>
        <strong>Save this page.</strong> It is how you get back to your booking.{" "}
        {closed
          ? `Online changes are closed for this appointment. To change or cancel, call the shop at ${SHOP.phone}.`
          : away
            ? `${booking.barberName} can't do this appointment. You can change or cancel online until it starts.`
            : `You can change or cancel online until ${changeDeadline(booking.startsAt)} (Toronto time).`}
      </Note>
      <Actions>
        <Link href={`/book/manage/${token}`} className={buttonClass("primary")}>
          Change or cancel
        </Link>
        <Link href="/book" className={buttonClass("secondary")}>
          Book another appointment
        </Link>
      </Actions>
    </Screen>
  );
}
