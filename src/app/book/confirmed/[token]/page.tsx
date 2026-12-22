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
  if (!booking) notFound();
  // Cosmetic only: the booking does not record whether "any barber" was chosen.
  const pickedForYou = (await searchParams).barber === "any";

  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-6 md:my-10 md:max-w-160 md:flex-none md:rounded-3xl md:border md:border-line md:bg-surface md:p-10">
      <div className="md:flex md:items-center md:gap-5">
        <span className="grid size-[60px] shrink-0 place-items-center rounded-full border-2 border-pine bg-pine-soft">
          <CheckIcon className="size-9 text-pine" />
        </span>
        <h1 className="mt-4 md:mt-0">You&apos;re booked</h1>
      </div>

      <dl className="rounded-card border border-line bg-surface px-4 md:bg-cream">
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
        {booking.customerName ? <Row label="Booked for" value={booking.customerName} /> : null}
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
}: {
  label: string;
  value: string;
  note?: string;
}) {
  return (
    <div className="border-b border-line py-3">
      <dt className="text-muted">{label}</dt>
      <dd className="font-semibold">{value}</dd>
      {note ? <dd className="text-muted">{note}</dd> : null}
    </div>
  );
}
