import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "../../../_components/staff-parts";
import { loadBarber } from "../../load-barber";
import { NameForm } from "../../name-form";

export const metadata: Metadata = {
  title: "Rename barber",
  robots: { index: false, follow: false },
};

type Props = PageProps<"/staff/barbers/[barberId]/rename">;

export default function RenamePage({ params }: Props) {
  return (
    <Suspense fallback={<Loading />}>
      <Rename params={params} />
    </Suspense>
  );
}

async function Rename({ params }: Pick<Props, "params">) {
  const { id, name } = await loadBarber(params);
  return <NameForm barber={{ id, name }} />;
}
