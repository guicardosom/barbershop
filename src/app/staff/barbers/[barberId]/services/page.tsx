import type { Metadata } from "next";
import { Suspense } from "react";
import { getDb } from "@/db";
import { listServices } from "@/owner/services";
import { Loading } from "../../../_components/staff-parts";
import { loadBarber } from "../../load-barber";
import { ServicesForm } from "./services-form";

export const metadata: Metadata = {
  title: "Barber's services",
  robots: { index: false, follow: false },
};

type Props = PageProps<"/staff/barbers/[barberId]/services">;

export default function BarberServicesPage({ params }: Props) {
  return (
    <Suspense fallback={<Loading />}>
      <Services params={params} />
    </Suspense>
  );
}

async function Services({ params }: Pick<Props, "params">) {
  const barber = await loadBarber(params);
  const services = (await listServices(getDb(), new Date())).filter((s) => s.active);
  return (
    <ServicesForm
      barberId={barber.id}
      name={barber.name}
      services={services}
      does={services.filter((s) => barber.serviceIds.includes(s.id)).map((s) => s.id)}
    />
  );
}
