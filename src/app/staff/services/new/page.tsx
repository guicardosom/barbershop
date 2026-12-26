import type { Metadata } from "next";
import { Suspense } from "react";
import { requireOwner } from "@/auth/require";
import { Loading } from "../../_components/staff-parts";
import { ServiceForm } from "../service-form";

export const metadata: Metadata = {
  title: "Add service",
  robots: { index: false, follow: false },
};

export default function NewServicePage() {
  return (
    <Suspense fallback={<Loading />}>
      <New />
    </Suspense>
  );
}

async function New() {
  await requireOwner();
  return <ServiceForm />;
}
