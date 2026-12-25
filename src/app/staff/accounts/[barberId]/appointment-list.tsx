// Booked appointments with how to reach each customer, for the owner to move or
// cancel by hand. No state, so server and client screens both use it.
import { useId } from "react";
import type { UpcomingAppointment } from "@/auth/accounts";
import { formatDayHeadingAt, formatTimeRange } from "@/booking/display";

export function AppointmentList({ appointments }: { appointments: UpcomingAppointment[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {appointments.map((appointment) => (
        <Appointment key={appointment.id} appointment={appointment} />
      ))}
    </ul>
  );
}

export const upcomingTitle = (count: number) =>
  count === 1 ? "1 upcoming appointment is still booked" : `${count} upcoming appointments are still booked`;

const link = "inline-flex min-h-11 items-center font-semibold text-pine underline underline-offset-4 break-all";

function Appointment({ appointment }: { appointment: UpcomingAppointment }) {
  const id = useId();
  const startsAt = new Date(appointment.startsAt);
  const { walkIn, customerName, phone, email, serviceName } = appointment;
  return (
    <li aria-labelledby={id} className="rounded-card border border-line bg-cream p-4">
      <h2 id={id} className="text-xl leading-7">
        {formatDayHeadingAt(startsAt)}
      </h2>
      <p className="text-muted">{formatTimeRange(startsAt, new Date(appointment.endsAt))}</p>
      <dl className="mt-2 flex flex-col gap-3">
        <Detail label="Service">{serviceName}</Detail>
        <Detail label={walkIn ? "Walk-in" : "Customer"}>{customerName ?? "Not given"}</Detail>
        {walkIn ? null : (
          <>
            <Detail label="Phone">
              {phone ? (
                <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className={link}>
                  {phone}
                </a>
              ) : (
                <span className="font-normal text-muted">Not given</span>
              )}
            </Detail>
            <Detail label="Email">
              {email ? (
                <a href={`mailto:${email}`} className={link}>
                  {email}
                </a>
              ) : (
                <span className="font-normal text-muted">Not given</span>
              )}
            </Detail>
          </>
        )}
      </dl>
    </li>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-sm leading-5 text-muted">{label}</dt>
      <dd className="font-semibold">{children}</dd>
    </div>
  );
}
