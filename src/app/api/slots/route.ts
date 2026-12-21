import { connection } from "next/server";
import { getDb } from "@/db";
import { listSlots } from "@/booking/slots";
import { logError } from "@/lib/log-error";

// Free start times for one shop day: GET /api/slots?serviceId=...&barberId=...&date=2027-03-14
//
// Never cached: a time can be taken at any moment. The answer carries the
// server's own clock in `now`, because the screens work out today, the first
// and last bookable day and the booking window from it, never from the browser's
// clock. The lookup rate limit is added here in build step 4.3.
const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function GET(request: Request) {
  await connection();
  const params = new URL(request.url).searchParams;

  try {
    const now = new Date();
    const result = await listSlots(
      {
        serviceId: params.get("serviceId"),
        barberId: params.get("barberId"),
        date: params.get("date"),
      },
      { db: getDb(), now: () => now },
    );
    if (!result.ok) {
      const status = result.reason === "invalid_input" ? 400 : 404;
      return Response.json({ error: result.reason }, { status, headers: NO_STORE });
    }
    return Response.json(
      { now: now.toISOString(), slots: result.slots.map((slot) => slot.toISOString()) },
      { headers: NO_STORE },
    );
  } catch (error) {
    logError("GET /api/slots", error);
    return Response.json({ error: "error" }, { status: 500, headers: NO_STORE });
  }
}
