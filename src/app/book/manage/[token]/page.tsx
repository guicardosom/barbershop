import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getDb } from "@/db";
import { getManagedBooking } from "@/booking/managed-booking";
import { ManageFlow } from "./manage-flow";

// Cancel and reschedule by private link (F7). Protected like the confirmation
// page: no third-party scripts, not cached or indexed, no Referer (headers in
// next.config.ts), and an unknown token gets the generic not-found page.
export const metadata: Metadata = {
  title: "Your booking",
  robots: { index: false, follow: false },
};

export default function ManagePage({ params }: PageProps<"/book/manage/[token]">) {
  return (
    <Suspense fallback={<p className="px-4 py-6">Loading your booking…</p>}>
      <Manage params={params} />
    </Suspense>
  );
}

async function Manage({ params }: Pick<PageProps<"/book/manage/[token]">, "params">) {
  await connection();
  const { token } = await params;
  const now = new Date();
  const booking = await getManagedBooking(getDb(), token, now);
  if (!booking) notFound();
  return <ManageFlow token={token} booking={booking} nowIso={now.toISOString()} />;
}
