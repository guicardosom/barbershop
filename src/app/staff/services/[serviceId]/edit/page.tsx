import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "../../../_components/staff-parts";
import { loadService } from "../../load-service";
import { ServiceForm } from "../../service-form";

export const metadata: Metadata = {
  title: "Edit service",
  robots: { index: false, follow: false },
};

type Props = PageProps<"/staff/services/[serviceId]/edit">;

export default function EditServicePage({ params }: Props) {
  return (
    <Suspense fallback={<Loading />}>
      <Edit params={params} />
    </Suspense>
  );
}

async function Edit({ params }: Pick<Props, "params">) {
  return <ServiceForm service={await loadService(params)} />;
}
