import type { Metadata } from "next";
import { Suspense } from "react";
import { requireOwner } from "@/auth/require";
import { formatPrice } from "@/booking/display";
import { buttonClass } from "@/components/ui/button";
import { getDb } from "@/db";
import { listServices } from "@/owner/services";
import { ActiveMark, Note } from "../_components/owner-parts";
import { BackLink, Loading, Screen, Title } from "../_components/staff-parts";

export const metadata: Metadata = {
  title: "Services",
  robots: { index: false, follow: false },
};

export default function ServicesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Services />
    </Suspense>
  );
}

async function Services() {
  await requireOwner();
  const services = await listServices(getDb(), new Date());

  return (
    <Screen>
      <BackLink href="/staff">Staff home</BackLink>
      <Title
        eyebrow="Owner"
        intro="What customers can book. Inactive services are hidden from online booking."
      >
        Services
      </Title>
      <a href="/staff/services/new" className={buttonClass("primary")}>
        Add service
      </a>
      <ul className="flex flex-col gap-3">
        {services.map((service) => (
          <li
            key={service.id}
            className={`flex flex-col gap-3 rounded-card border border-line p-4 ${service.active ? "bg-cream" : "bg-sand"}`}
          >
            <div>
              <h2 className="text-xl leading-7 break-words">{service.name}</h2>
              <p className="text-muted">
                {service.durationMinutes} min · {formatPrice(service.priceCents)}
              </p>
            </div>
            <ActiveMark active={service.active} />
            <div className="grid grid-cols-2 gap-3">
              <a href={`/staff/services/${service.id}/edit`} className={buttonClass("secondary")}>
                Edit<span className="sr-only"> {service.name}</span>
              </a>
              <a href={`/staff/services/${service.id}/status`} className={buttonClass("secondary")}>
                {service.active ? "Deactivate" : "Reactivate"}
                <span className="sr-only"> {service.name}</span>
              </a>
            </div>
          </li>
        ))}
      </ul>
      <Note>A new service goes last in the list. There is no reordering.</Note>
    </Screen>
  );
}
