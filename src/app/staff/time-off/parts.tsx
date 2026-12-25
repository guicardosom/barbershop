// Pieces of the time off screens (docs/design/16-*). No state and no server code.
import type { ReactNode } from "react";
import { describeTimeOff, formatDayHeadingAt, formatTime } from "@/booking/display";
import type { Affected } from "@/booking/time-off";
import { CheckIcon, ClockIcon, CrossCircleIcon, WarningIcon } from "@/components/ui/icons";

export const STATUS = {
  pending: { label: "Pending", box: "bg-cream", icon: <ClockIcon className="size-5 shrink-0" /> },
  approved: {
    label: "Approved",
    box: "bg-pine-soft",
    icon: <CheckIcon className="size-5 shrink-0 text-pine" />,
  },
  rejected: { label: "Refused", box: "bg-sand", icon: <CrossCircleIcon className="size-5 shrink-0" /> },
} as const;

/** One time off in a list. */
export function TimeOffCard({
  barberName,
  startsAt,
  endsAt,
  status,
  statusNote,
  children,
}: {
  barberName?: string;
  startsAt: Date;
  endsAt: Date;
  status: keyof typeof STATUS;
  statusNote?: string;
  children?: ReactNode;
}) {
  const { days, time } = describeTimeOff(startsAt, endsAt);
  const { label, box, icon } = STATUS[status];
  return (
    <li className={`flex flex-col gap-3 rounded-card border border-line p-4 ${box}`}>
      <div>
        {barberName ? <p className="font-semibold">{barberName}</p> : null}
        <h3 className="text-xl leading-7">{days}</h3>
        <p className="text-muted">{time}</p>
        <p className="mt-1 flex items-center gap-2 font-semibold">
          {icon}
          {statusNote ? `${label}: ${statusNote}` : label}
        </p>
      </div>
      {children}
    </li>
  );
}

export const affectedTitle = (count: number) =>
  count === 0
    ? "No bookings are affected"
    : count === 1
      ? "1 booking needs a new barber"
      : `${count} bookings need a new barber`;

export const NOTHING_CANCELLED =
  "Nothing is cancelled. Each customer is offered another barber, or asked to pick another time.";

export function AffectedList({ affected }: { affected: Affected[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {affected.map((booking) => (
        <li key={booking.id} className="rounded-card border border-line bg-cream p-4">
          <p className="font-semibold">
            {formatDayHeadingAt(booking.startsAt)} · {formatTime(booking.startsAt)}
          </p>
          <p className="text-muted">
            {booking.serviceName}
            {booking.customerName ? ` · ${booking.customerName}` : ""}
          </p>
          {booking.replacement ? (
            <p className="flex items-center gap-2">
              <CheckIcon className="size-5 shrink-0 text-pine" />
              <span>
                Would be offered to <strong>{booking.replacement.name}</strong>
              </span>
            </p>
          ) : (
            <p className="flex items-center gap-2 font-semibold">
              <WarningIcon className="size-5 shrink-0 text-warn" />
              No one is free
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
