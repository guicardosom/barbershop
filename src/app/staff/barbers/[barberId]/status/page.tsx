import type { Metadata } from "next";
import { Suspense } from "react";
import { getDb } from "@/db";
import { hasVisitsAhead, previewRemoval } from "@/owner/barbers";
import { Loading } from "../../../_components/staff-parts";
import { loadBarber } from "../../load-barber";
import { StatusForm } from "./status-form";

export const metadata: Metadata = {
  title: "Barber status",
  robots: { index: false, follow: false },
};

type Props = PageProps<"/staff/barbers/[barberId]/status">;

export default function BarberStatusPage({ params }: Props) {
  return (
    <Suspense fallback={<Loading />}>
      <Status params={params} />
    </Suspense>
  );
}

async function Status({ params }: Pick<Props, "params">) {
  const { id, name, active } = await loadBarber(params);
  const affected = active ? await previewRemoval(getDb(), id, new Date()) : [];
  const booked = active && (await hasVisitsAhead(getDb(), id, new Date()));
  return <StatusForm barberId={id} name={name} active={active} affected={affected} booked={booked} />;
}
