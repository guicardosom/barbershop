import type { Metadata } from "next";
import { Suspense } from "react";
import { requireOwner } from "@/auth/require";
import { Loading } from "../../_components/staff-parts";
import { NameForm } from "../name-form";

export const metadata: Metadata = {
  title: "Add barber",
  robots: { index: false, follow: false },
};

export default function NewBarberPage() {
  return (
    <Suspense fallback={<Loading />}>
      <New />
    </Suspense>
  );
}

async function New() {
  await requireOwner();
  return <NameForm />;
}
