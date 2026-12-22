import { connection } from "next/server";
import { getDb } from "@/db";
import { movingBooking } from "@/booking/change-booking";
import { listSlots } from "@/booking/slots";
import { clientAddress, clientKeyHash, getRateLimitSecret } from "@/lib/client-address";
import { hitRateLimit } from "@/lib/rate-limit";
import { logError } from "@/lib/log-error";

// Free start times for one shop day: GET /api/slots?serviceId=...&barberId=...&date=2027-03-14
//
// Never cached: a time can be taken at any moment. The answer carries the
// server's own clock in `now`, because the screens work out today, the first
// and last bookable day and the booking window from it, never from the browser's
// clock. Limited to 60 lookups a minute per client (src/lib/rate-limit.ts).
const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function GET(request: Request) {
  await connection();
  const params = new URL(request.url).searchParams;

  try {
    const now = new Date();
    const db = getDb();

    const keyHash = clientKeyHash(getRateLimitSecret(), "slots", clientAddress(request.headers));
    // Old windows are cleaned up on about one lookup in twenty.
    const limit = await hitRateLimit({ db, now, scope: "slots", keyHash, prune: Math.random() < 0.05 });
    if (!limit.allowed) {
      return Response.json(
        { error: "rate_limited" },
        { status: 429, headers: { ...NO_STORE, "Retry-After": String(limit.retryAfterSeconds) } },
      );
    }

    const result = await listSlots(
      {
        serviceId: params.get("serviceId"),
        barberId: params.get("barberId"),
        date: params.get("date"),
      },
      // Rescheduling: the token goes in a header, not the URL, so it is not
      // in request logs. It only lets a booking's own time count as free.
      { db, now: () => now, moving: await movingBooking(db, request.headers.get("x-manage-token")) },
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
