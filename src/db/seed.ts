// Seed data for the made-up shop. Run with `pnpm db:seed`, which uses the
// Neon development branch from .env.local.
//
// Safe to run more than once: every row has a fixed id and is upserted.
// Only reference data is seeded: no customers or appointments.
//
// Runs with Node's built-in TypeScript support (no build step), so imports
// keep their .ts extension and only type syntax Node can strip is allowed.
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import {
  barberServices,
  barbers,
  services,
  workingHours,
} from "./schema.ts";

// Fixed ids keep the seed idempotent. Readable on purpose: the third group
// says what kind of row it is (1 service, 2 barber, 3 working hours).
const seedId = (kind: number, n: number) =>
  `00000000-0000-4000-${8000 + kind}-${String(n).padStart(12, "0")}`;

const SERVICES = {
  haircut: seedId(1, 1),
  beardTrim: seedId(1, 2),
  combo: seedId(1, 3),
  kidsCut: seedId(1, 4),
};

const BARBERS = {
  marco: seedId(2, 1),
  dana: seedId(2, 2),
  theo: seedId(2, 3),
};

const serviceRows = [
  { id: SERVICES.haircut, name: "Haircut", durationMinutes: 30, priceCents: 3500, sortOrder: 1 },
  { id: SERVICES.beardTrim, name: "Beard trim", durationMinutes: 20, priceCents: 2000, sortOrder: 2 },
  { id: SERVICES.combo, name: "Haircut and beard trim", durationMinutes: 50, priceCents: 5000, sortOrder: 3 },
  { id: SERVICES.kidsCut, name: "Kids cut (under 12)", durationMinutes: 25, priceCents: 2500, sortOrder: 4 },
];

const barberRows = [
  { id: BARBERS.marco, name: "Marco" },
  { id: BARBERS.dana, name: "Dana" },
  { id: BARBERS.theo, name: "Theo" },
];

const barberServiceRows = [
  ...Object.values(SERVICES).map((serviceId) => ({ barberId: BARBERS.marco, serviceId })),
  ...Object.values(SERVICES).map((serviceId) => ({ barberId: BARBERS.dana, serviceId })),
  // Theo does not do kids cuts, so "any barber" logic has something to skip.
  { barberId: BARBERS.theo, serviceId: SERVICES.haircut },
  { barberId: BARBERS.theo, serviceId: SERVICES.beardTrim },
  { barberId: BARBERS.theo, serviceId: SERVICES.combo },
];

// Shop-local times (America/Toronto). Weekday: 1 = Monday ... 7 = Sunday.
// Tuesday to Saturday, with a lunch break between the two rows of each day.
// Saturday closes early. Dana takes Wednesdays off.
type Shift = { weekday: number; startTime: string; endTime: string };
function week(skip: number[] = []): Shift[] {
  const shifts: Shift[] = [];
  for (const weekday of [2, 3, 4, 5, 6]) {
    if (skip.includes(weekday)) continue;
    const close = weekday === 6 ? "16:00" : "18:00";
    shifts.push({ weekday, startTime: "09:00", endTime: "12:00" });
    shifts.push({ weekday, startTime: "13:00", endTime: close });
  }
  return shifts;
}

let hoursCounter = 0;
const workingHoursRows = [
  ...week().map((s) => ({ barberId: BARBERS.marco, ...s })),
  ...week([3]).map((s) => ({ barberId: BARBERS.dana, ...s })),
  ...week().map((s) => ({ barberId: BARBERS.theo, ...s })),
].map((row) => ({ id: seedId(3, ++hoursCounter), ...row }));

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set (expected in .env.local)");
  }
  const pool = new Pool({ connectionString, max: 1 });
  const db = drizzle(pool);

  try {
    await db.transaction(async (tx) => {
      await tx
        .insert(services)
        .values(serviceRows)
        .onConflictDoUpdate({
          target: services.id,
          set: {
            name: sql`excluded.name`,
            durationMinutes: sql`excluded.duration_minutes`,
            priceCents: sql`excluded.price_cents`,
            sortOrder: sql`excluded.sort_order`,
            updatedAt: sql`now()`,
          },
        });

      await tx
        .insert(barbers)
        .values(barberRows)
        .onConflictDoUpdate({
          target: barbers.id,
          set: { name: sql`excluded.name`, updatedAt: sql`now()` },
        });

      await tx.insert(barberServices).values(barberServiceRows).onConflictDoNothing();

      await tx
        .insert(workingHours)
        .values(workingHoursRows)
        .onConflictDoUpdate({
          target: workingHours.id,
          set: {
            barberId: sql`excluded.barber_id`,
            weekday: sql`excluded.weekday`,
            startTime: sql`excluded.start_time`,
            endTime: sql`excluded.end_time`,
            updatedAt: sql`now()`,
          },
        });
    });

    console.log(
      `Seeded ${serviceRows.length} services, ${barberRows.length} barbers, ` +
        `${barberServiceRows.length} barber services and ` +
        `${workingHoursRows.length} working-hours rows.`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  // Print only the message: errors from pg can include connection details.
  console.error("Seed failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
