import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "../../../_components/staff-parts";
import { loadBarber } from "../../load-barber";
import { HoursForm } from "./hours-form";

export const metadata: Metadata = {
  title: "Weekly hours",
  robots: { index: false, follow: false },
};

type Props = PageProps<"/staff/barbers/[barberId]/hours">;

export default function HoursPage({ params }: Props) {
  return (
    <Suspense fallback={<Loading />}>
      <Hours params={params} />
    </Suspense>
  );
}

async function Hours({ params }: Pick<Props, "params">) {
  const { id, name, hours } = await loadBarber(params);
  return <HoursForm barberId={id} name={name} hours={hours} />;
}
