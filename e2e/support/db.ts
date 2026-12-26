// Direct database access for the tests, as the database owner. Used to reset
// state between tests and to set up cases the screens cannot reach by
// themselves (someone else taking a time, a barber leaving).
import { execFileSync } from "node:child_process";
import { Client } from "pg";
import { clientKeyHash, getRateLimitSecret, NO_CLIENT_ADDRESS } from "../../src/lib/client-address";
import { E2E_RATE_LIMIT_SECRET, e2eUrls } from "./env";

// The seed's fixed ids (src/db/seed.ts).
export const BARBER_IDS = {
  marco: "00000000-0000-4000-8002-000000000001",
  dana: "00000000-0000-4000-8002-000000000002",
  theo: "00000000-0000-4000-8002-000000000003",
} as const;
export const HAIRCUT_ID = "00000000-0000-4000-8001-000000000001";

export async function withOwner<T>(work: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: e2eUrls().owner });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/** Back to the freshly seeded shop: no bookings, nobody counted, everything active, only the owner's login. */
export async function resetState() {
  await withOwner(async (client) => {
    await client.query("TRUNCATE emails, appointments, customers, time_off, rate_limits, session");
    await client.query("UPDATE barbers SET active = true, user_id = NULL");
    await client.query(`DELETE FROM "user" WHERE role = 'barber'`);
    await client.query("UPDATE services SET active = true");
    // Hours a test added; the seed's rows have fixed ids.
    await client.query("DELETE FROM working_hours WHERE id::text NOT LIKE '00000000-0000-4000-8003-%'");
  });
}

export async function countAppointments(): Promise<number> {
  return withOwner(async (client) => {
    const { rows } = await client.query("SELECT count(*)::int AS n FROM appointments");
    return rows[0].n as number;
  });
}

/** Someone else's booking of a haircut with this barber at this time. */
export async function bookElsewhere(barberId: string, startsAtIso: string, minutes = 30) {
  await withOwner(async (client) => {
    const customer = await client.query(
      "INSERT INTO customers (name, email) VALUES ('Someone Else', 'else@example.com') RETURNING id",
    );
    await client.query(
      `INSERT INTO appointments
         (barber_id, service_id, customer_id, source, starts_at, ends_at, price_cents)
       VALUES ($1, $2, $3, 'online', $4::timestamptz, $4::timestamptz + make_interval(mins => $5), 3500)`,
      [barberId, HAIRCUT_ID, customer.rows[0].id, startsAtIso, minutes],
    );
  });
}

export async function deactivateBarber(barberId: string) {
  await withOwner((client) => client.query("UPDATE barbers SET active = false WHERE id = $1", [barberId]));
}

export async function deactivateService(serviceId: string) {
  await withOwner((client) => client.query("UPDATE services SET active = false WHERE id = $1", [serviceId]));
}

/**
 * Uses up the booking limit for the one shared key the local server sees
 * (no Vercel, so no client address), in this and the next window.
 */
export async function useUpBookingLimit() {
  const key = clientKeyHash(
    getRateLimitSecret({ RATE_LIMIT_SECRET: E2E_RATE_LIMIT_SECRET }),
    "booking",
    NO_CLIENT_ADDRESS,
  );
  const windowMs = 10 * 60 * 1000;
  const start = Math.floor(Date.now() / windowMs) * windowMs;
  await withOwner(async (client) => {
    for (const windowStart of [start, start + windowMs]) {
      await client.query(
        `INSERT INTO rate_limits (scope, key_hash, window_start, count) VALUES ('booking', $1, $2, 5)
         ON CONFLICT (scope, key_hash, window_start) DO UPDATE SET count = 5`,
        [key, new Date(windowStart)],
      );
    }
  });
}

/** Removes all of a barber's working hours, so none of their times is offered any more. */
export async function removeWorkingHours(barberId: string) {
  await withOwner((client) => client.query("DELETE FROM working_hours WHERE barber_id = $1", [barberId]));
}

/**
 * Puts the seeded shop back after a test changed it. The seed only adds what is
 * missing (D-102), so the shop's rows are emptied first, with any bookings.
 */
export async function restoreSeed() {
  await withOwner((client) =>
    client.query("TRUNCATE barbers, services, barber_services, working_hours CASCADE"),
  );
  execFileSync(process.execPath, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "src/db/seed.ts"], {
    env: { ...process.env, DATABASE_URL: e2eUrls().app },
    stdio: "pipe",
  });
}

/**
 * Moves the only booking, to get near or past its time without waiting. Its
 * barber is given hours over the new time: outside them it would need a new
 * barber (D-99), and whether it is depends on when the test runs.
 */
export async function moveOnlyBooking(minutesFromNow: number) {
  await withOwner(async (client) => {
    // Never past the shop's midnight, as hours belong to one weekday.
    await client.query(
      `UPDATE appointments SET starts_at = now() + make_interval(mins => $1),
         ends_at = LEAST(
           now() + make_interval(mins => $1 + 30),
           ((((now() + make_interval(mins => $1)) AT TIME ZONE 'America/Toronto')::date + 1)::timestamp
             AT TIME ZONE 'America/Toronto'))`,
      [minutesFromNow],
    );
    await client.query(
      `INSERT INTO working_hours (barber_id, weekday, start_time, end_time)
       SELECT barber_id, EXTRACT(ISODOW FROM starts), starts::time,
         -- The clocks going back can end a visit "before" it starts.
         CASE WHEN ends::date > starts::date OR ends <= starts THEN '24:00'::time ELSE ends::time END
       FROM (SELECT barber_id, starts_at AT TIME ZONE 'America/Toronto' AS starts,
         ends_at AT TIME ZONE 'America/Toronto' AS ends FROM appointments) AS moved`,
    );
  });
}

/** A Thursday at least three days ahead, early afternoon in Toronto: every seeded barber works then. */
export function comingThursday(): Date {
  const when = new Date(Date.now() + 3 * 86_400_000);
  while (when.getUTCDay() !== 4) when.setUTCDate(when.getUTCDate() + 1);
  when.setUTCHours(19, 0, 0, 0);
  return when;
}

/** A finished visit, for the customer screens. */
export async function pastVisit(name: string, email: string) {
  await withOwner(async (client) => {
    const customer = await client.query(
      "INSERT INTO customers (name, email, phone) VALUES ($1, $2, '(416) 555-0188') RETURNING id",
      [name, email],
    );
    await client.query(
      `INSERT INTO appointments
         (barber_id, service_id, customer_id, source, status, starts_at, ends_at, price_cents)
       VALUES ($1, $2, $3, 'online', 'completed', now() - interval '3 days',
         now() - interval '3 days' + interval '30 minutes', 3500)`,
      [BARBER_IDS.marco, HAIRCUT_ID, customer.rows[0].id],
    );
  });
}
