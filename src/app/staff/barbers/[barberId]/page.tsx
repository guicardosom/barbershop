import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { buttonClass } from "@/components/ui/button";
import { getDb } from "@/db";
import { listServices } from "@/owner/services";
import { ActiveMark } from "../../_components/owner-parts";
import { BackLink, Loading, Screen, Title } from "../../_components/staff-parts";
import { WEEKDAYS, formatClock } from "../hours-text";
import { loadBarber } from "../load-barber";

export const metadata: Metadata = {
  title: "Barber",
  robots: { index: false, follow: false },
};

type Props = PageProps<"/staff/barbers/[barberId]">;

export default function BarberPage({ params }: Props) {
  return (
    <Suspense fallback={<Loading />}>
      <Barber params={params} />
    </Suspense>
  );
}

async function Barber({ params }: Pick<Props, "params">) {
  const barber = await loadBarber(params);
  const does = (await listServices(getDb(), new Date())).filter(
    (s) => s.active && barber.serviceIds.includes(s.id),
  );
  const path = `/staff/barbers/${barber.id}`;

  return (
    <Screen>
      <BackLink href="/staff/barbers">Barbers</BackLink>
      <Title eyebrow="Owner" intro="Name, services and weekly hours.">
        {barber.name}
      </Title>
      <Section title="Name" href={`${path}/rename`} action="Rename">
        <p className="font-display font-semibold text-xl leading-7 break-words">{barber.name}</p>
      </Section>
      <Section title="Status" href={`${path}/status`} action={barber.active ? "Deactivate" : "Reactivate"}>
        <ActiveMark active={barber.active} />
        <p className="text-muted">{barber.active ? "Can be booked online." : "Hidden from online booking."}</p>
      </Section>
      <Section title="Services" href={`${path}/services`} action="Change services">
        <p className="text-muted">{does.map((s) => s.name).join(", ") || "None yet."}</p>
      </Section>
      <Section title="Weekly hours" href={`${path}/hours`} action="Change hours">
        <dl>
          {WEEKDAYS.map((day, i) => {
            const periods = barber.hours.filter((h) => h.weekday === i + 1);
            return (
              <div key={day} className="border-b border-line py-2">
                <dt className="text-sm leading-5 text-muted">{day}</dt>
                {periods.length === 0 ? <dd className="font-semibold">Day off</dd> : null}
                {periods.map((p) => (
                  <dd key={p.start} className="font-semibold">
                    {formatClock(p.start)} – {formatClock(p.end)}
                  </dd>
                ))}
              </div>
            );
          })}
        </dl>
      </Section>
    </Screen>
  );
}

function Section({
  title,
  href,
  action,
  children,
}: {
  title: string;
  href: string;
  action: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 rounded-card border border-line bg-cream p-4">
      <div className="flex flex-col gap-1">
        <h2 className="font-body text-base font-semibold">{title}</h2>
        {children}
      </div>
      <a href={href} className={buttonClass("secondary")}>
        {action}
      </a>
    </section>
  );
}
