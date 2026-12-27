import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Loading } from "../../../_components/staff-parts";
import { loadBarber } from "../load-barber";
import { CreateForm } from "./create-form";

export const metadata: Metadata = {
  title: "Create account",
  robots: { index: false, follow: false },
};

type Props = PageProps<"/staff/accounts/[barberId]/create">;

export default function CreateAccountPage({ params }: Props) {
  return (
    <Suspense fallback={<Loading />}>
      <Create params={params} />
    </Suspense>
  );
}

async function Create({ params }: Pick<Props, "params">) {
  const barber = await loadBarber(params);
  if (barber.userId) redirect("/staff/accounts");
  return <CreateForm barberId={barber.barberId} name={barber.name} hidden={!barber.active} />;
}
