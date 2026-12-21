import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getDb } from "@/db";
import { getConfirmation } from "@/booking/confirmation";
import { formatDayHeadingAt, formatPrice, formatTimeRange } from "@/booking/display";
import { buttonClass } from "@/components/ui/button";
import { CheckIcon } from "@/components/ui/icons";
import { SHOP } from "@/lib/shop";

// The private confirmation page. The token in the link is the only way in, so
// this page loads no third-party scripts, is not cached or indexed, and sends no
// Referer (headers in next.config.ts). An unknown token gets the same generic
// not-found page as any other missing URL.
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
  if (!booking) notFound();
  // Cosmetic only: the booking does not record whether "any barber" was chosen.
  const pickedForYou = (await searchParams).barber === "any";

  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-6">
      <div>
        <span className="grid size-16 place-items-center rounded-full border-2 border-pine bg-pine-soft">
          <CheckIcon className="size-8 text-pine" />
        </span>
        <h1 className="mt-4">You&apos;re booked</h1>
      </div>

      <dl className="rounded-card border border-line bg-surface px-4">
        <Row label="Service" value={`${booking.serviceName} · ${booking.durationMinutes} min`} />
        <Row
          label="Barber"
          value={booking.barberName}
          note={pickedForYou ? "Picked for you from Any barber" : undefined}
        />
        <Row
          label="When"
          value={formatDayHeadingAt(booking.startsAt)}
          note={`${formatTimeRange(booking.startsAt, booking.endsAt)} (Toronto time)`}
        />
        <Row label="Price" value={formatPrice(booking.priceCents)} note="Pay in the shop" />
        {booking.customerName ? <Row label="Booked for" value={booking.customerName} last /> : null}
      </dl>

      <div className="rounded-card bg-sand p-4">
        <p className="font-semibold">{SHOP.name}</p>
        <p className="text-muted">{SHOP.address}</p>
      </div>

      {/* Step 5 replaces this line with the email note and removes the phone number. */}
      <p>
        To change or cancel your booking, call the shop at <strong>{SHOP.phone}</strong>.
      </p>

      <Link href="/book" className={buttonClass("secondary", "mt-auto")}>
        Book another appointment
      </Link>
    </div>
  );
}

function Row({
  label,
  value,
  note,
  last,
}: {
  label: string;
  value: string;
  note?: string;
  last?: boolean;
}) {
  return (
    <div className={`py-3 ${last ? "" : "border-b border-line"}`}>
      <dt className="text-muted">{label}</dt>
      <dd className="font-semibold">{value}</dd>
      {note ? <dd className="text-muted">{note}</dd> : null}
    </div>
  );
}
