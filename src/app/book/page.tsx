import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { getDb } from "@/db";
import { listActiveServices, listServiceBarbers } from "@/booking/queries";
import { BookingFlow } from "./booking-flow";
import { BookingSkeleton } from "./skeleton";
import type { BarberOption } from "./types";

export const metadata: Metadata = { title: "Book an appointment" };

export default function BookPage() {
  return (
    <Suspense fallback={<BookingSkeleton />}>
      <Book />
    </Suspense>
  );
}

async function Book() {
  // Services, barbers and the clock are read per request, never prerendered.
  await connection();
  const db = getDb();
  const [services, links] = await Promise.all([listActiveServices(db), listServiceBarbers(db)]);

  const barbersByService: Record<string, BarberOption[]> = {};
  for (const { serviceId, barberId, name } of links) {
    (barbersByService[serviceId] ??= []).push({ id: barberId, name });
  }

  return (
    <BookingFlow
      services={services}
      barbersByService={barbersByService}
      nowIso={new Date().toISOString()}
      // A NEXT_PUBLIC_ value is baked in when the app is built, so changing it
      // needs a redeploy (docs/deploy.md).
      siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || null}
    />
  );
}
