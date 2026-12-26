import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "../../../_components/staff-parts";
import { loadBarberWithLogin } from "../load-barber";
import { ResetForm } from "./reset-form";

export const metadata: Metadata = {
  title: "Reset password",
  robots: { index: false, follow: false },
};

type Props = PageProps<"/staff/accounts/[barberId]/reset">;

export default function ResetPage({ params }: Props) {
  return (
    <Suspense fallback={<Loading />}>
      <Reset params={params} />
    </Suspense>
  );
}

async function Reset({ params }: Pick<Props, "params">) {
  return <ResetForm {...await loadBarberWithLogin(params)} />;
}
