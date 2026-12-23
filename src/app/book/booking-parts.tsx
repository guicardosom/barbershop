// Pieces shared by the confirmation page and the manage screens. No state and
// no server code, so both server and client components can use them.
import { useId, type ReactNode, type Ref } from "react";
import { CHANGE_CUTOFF_HOURS } from "@/booking/config";
import { formatDayHeadingAt, formatPrice, formatTime, formatTimeRange } from "@/booking/display";
import { InfoIcon } from "@/components/ui/icons";
import { SHOP } from "@/lib/shop";

/** The same card as the booking steps: 640 px wide from 768 px. */
export function Screen({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-6 md:my-10 md:max-w-160 md:flex-none md:rounded-3xl md:border md:border-line md:bg-surface md:p-10">
      {children}
    </div>
  );
}

export function Heading({
  children,
  icon,
  tone = "good",
  headingRef,
}: {
  children: ReactNode;
  icon?: ReactNode;
  tone?: "good" | "neutral";
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  return (
    <div className="flex items-center gap-4 md:gap-5">
      {icon ? (
        <span
          className={`grid size-[60px] shrink-0 place-items-center rounded-full border-2 ${
            tone === "good" ? "border-pine bg-pine-soft text-pine" : "border-line-strong bg-sand"
          }`}
        >
          {icon}
        </span>
      ) : null}
      <h1 ref={headingRef} tabIndex={-1} className="outline-none">
        {children}
      </h1>
    </div>
  );
}

export type Booking = {
  serviceName: string;
  durationMinutes: number;
  priceCents: number;
  barberName: string;
  startsAt: Date | string;
  endsAt: Date | string;
  customerName?: string | null;
};

export function BookingDetails({
  booking,
  status,
  barberNote,
}: {
  booking: Booking;
  status?: string;
  barberNote?: string;
}) {
  const startsAt = new Date(booking.startsAt);
  return (
    <dl className="rounded-card border border-line bg-surface px-4 md:bg-cream">
      {status ? <Row label="Status" value={status} /> : null}
      <Row label="Service" value={`${booking.serviceName} · ${booking.durationMinutes} min`} />
      <Row label="Barber" value={booking.barberName} note={barberNote} />
      <Row
        label="When"
        value={formatDayHeadingAt(startsAt)}
        note={`${formatTimeRange(startsAt, new Date(booking.endsAt))} (Toronto time)`}
      />
      <Row
        label="Price"
        value={formatPrice(booking.priceCents)}
        note={status === "Cancelled" ? undefined : "Pay in the shop"}
      />
      {booking.customerName ? <Row label="Booked for" value={booking.customerName} /> : null}
    </dl>
  );
}

function Row({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="border-b border-line py-3 last:border-b-0">
      <dt className="text-muted">{label}</dt>
      <dd className="font-semibold">{value}</dd>
      {note ? <dd className="text-muted">{note}</dd> : null}
    </div>
  );
}

export function ShopBox() {
  return (
    <div className="rounded-card bg-sand p-4">
      <p className="font-semibold">{SHOP.name}</p>
      <p className="text-muted">{SHOP.address}</p>
      <p>
        <a
          href={SHOP.phoneHref}
          className="inline-flex min-h-11 items-center font-semibold text-pine underline underline-offset-4"
        >
          {SHOP.phone}
        </a>
      </p>
    </div>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-3 rounded-card bg-sand p-4">
      <InfoIcon className="size-6 shrink-0 text-pine" />
      <p className="min-w-0">{children}</p>
    </div>
  );
}

/** "Tuesday, January 5 at 8:00 am": until when a booking can be changed online. */
export function changeDeadline(startsAt: Date | string): string {
  const cutoff = new Date(new Date(startsAt).getTime() - CHANGE_CUTOFF_HOURS * 3_600_000);
  return `${formatDayHeadingAt(cutoff)} at ${formatTime(cutoff)}`;
}

/** Under each other on phones, side by side from 768 px. */
export function Actions({ children }: { children: ReactNode }) {
  return <div className="mt-auto flex flex-col gap-3 md:flex-row">{children}</div>;
}

/** A box for one side of "Now" and "New" on the review screen. */
export function MoveBox({
  label,
  title,
  startsAt,
  endsAt,
  chosen,
}: {
  label: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  chosen?: boolean;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={`rounded-card p-4 ${chosen ? "border-2 border-pine bg-pine-soft" : "border border-line bg-surface md:bg-cream"}`}
    >
      <h2 id={id} className="font-body text-sm leading-5 text-muted">
        {label}
      </h2>
      <p className="font-semibold">{title}</p>
      <p>{formatDayHeadingAt(startsAt)}</p>
      <p className="text-muted">{formatTimeRange(startsAt, endsAt)} (Toronto time)</p>
    </section>
  );
}
