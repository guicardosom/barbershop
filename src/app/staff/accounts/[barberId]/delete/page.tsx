import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db";
import { previewDelete } from "@/owner/delete-preview";
import { Loading } from "../../../_components/staff-parts";
import { loadBarberWithLogin } from "../load-barber";
import { DeleteForm } from "./delete-form";

export const metadata: Metadata = {
  title: "Delete account",
  robots: { index: false, follow: false },
};

type Props = PageProps<"/staff/accounts/[barberId]/delete">;

export default function DeletePage({ params }: Props) {
  return (
    <Suspense fallback={<Loading />}>
      <Delete params={params} />
    </Suspense>
  );
}

async function Delete({ params }: Pick<Props, "params">) {
  const { name, userId } = await loadBarberWithLogin(params);
  const preview = await previewDelete(getDb(), userId, new Date());
  if (!preview) redirect("/staff/accounts");
  return <DeleteForm name={name} userId={userId} preview={preview} />;
}
