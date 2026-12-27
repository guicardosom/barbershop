import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "../../../_components/staff-parts";
import { loadService } from "../../load-service";
import { StatusForm } from "./status-form";

export const metadata: Metadata = {
  title: "Service status",
  robots: { index: false, follow: false },
};

type Props = PageProps<"/staff/services/[serviceId]/status">;

export default function ServiceStatusPage({ params }: Props) {
  return (
    <Suspense fallback={<Loading />}>
      <Status params={params} />
    </Suspense>
  );
}

async function Status({ params }: Pick<Props, "params">) {
  return <StatusForm service={await loadService(params)} />;
}
