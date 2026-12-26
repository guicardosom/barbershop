// Pieces of the owner screens (docs/design/12-*, 17-* to 19-*). No state and no
// server code.
import type { ReactNode } from "react";
import { formatDayHeadingAt, formatTime } from "@/booking/display";
import { Alert } from "@/components/ui/alert";
import { CheckIcon, CrossCircleIcon, InfoIcon, WarningIcon } from "@/components/ui/icons";

/** A quiet aside on sand. */
export function Note({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-3 rounded-card bg-sand p-4 text-[15px] leading-[22px]">
      <InfoIcon className="size-5 shrink-0 text-pine" />
      <p>{children}</p>
    </div>
  );
}

export function SaveFailed({ what, lost }: { what: string; lost?: boolean }) {
  return (
    <Alert tone="danger" role="alert" title="Something went wrong">
      {lost ? (
        <>We couldn&apos;t tell whether that was saved. Check the current details before trying again.</>
      ) : (
        <>We couldn&apos;t {what}. Nothing was changed. Please try again.</>
      )}
    </Alert>
  );
}

export function ActiveMark({ active }: { active: boolean }) {
  return active ? (
    <p className="flex items-center gap-2 font-semibold">
      <CheckIcon className="size-5 shrink-0 text-pine" />
      Active
    </p>
  ) : (
    <p className="flex items-center gap-2 font-semibold text-muted">
      <CrossCircleIcon className="size-5 shrink-0" />
      Inactive
    </p>
  );
}

export const needTitle = (count: number) =>
  count === 1 ? "1 booking needs a new barber" : `${count} bookings need a new barber`;

export const emailedTitle = (count: number) =>
  count === 1 ? "1 customer was emailed" : `${count} customers were emailed`;

/** One booking in a list the owner reads before or after a change. */
export function BookingCard({
  startsAt,
  detail,
  phone,
  children,
}: {
  startsAt: Date;
  /** Service and customer. */
  detail: string;
  /** Undefined leaves the line out. */
  phone?: string | null;
  children?: ReactNode;
}) {
  return (
    <li className="rounded-card border border-line bg-cream p-4">
      <p className="font-semibold">
        {formatDayHeadingAt(startsAt)} · {formatTime(startsAt)}
      </p>
      <p className="text-muted">{detail}</p>
      {phone === undefined ? null : phone ? (
        <a
          href={`tel:${phone.replace(/[^\d+]/g, "")}`}
          className="inline-flex min-h-11 items-center font-semibold text-pine underline underline-offset-4"
        >
          {phone}
        </a>
      ) : (
        <p className="text-muted">No phone number given</p>
      )}
      {children}
    </li>
  );
}

export function WillBeOffered({ name, cancelOnly }: { name: string | undefined; cancelOnly?: boolean }) {
  if (cancelOnly) {
    return (
      <p className="flex items-center gap-2 font-semibold">
        <WarningIcon className="size-5 shrink-0 text-warn" />
        Can only cancel: this service is no longer offered
      </p>
    );
  }
  return name ? (
    <p className="flex items-center gap-2">
      <CheckIcon className="size-5 shrink-0 text-pine" />
      <span>
        <strong>{name}</strong> will be offered
      </span>
    </p>
  ) : (
    <p className="flex items-center gap-2 font-semibold">
      <WarningIcon className="size-5 shrink-0 text-warn" />
      No one else is free
    </p>
  );
}
