// F4: a barber can never be double-booked, even with simultaneous requests.
// Runs against the local test database only (see docs/testing.md).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appointments, barbers, customers, services } from "./schema";
import {
  createTestDb,
  pgErrorCode,
  resetAndMigrate,
  truncateAll,
} from "./test-db";

const EXCLUSION_VIOLATION = "23P01";
const CHECK_VIOLATION = "23514";
const DEADLOCK_DETECTED = "40P01";

const { pool, db } = createTestDb();

let serviceId: string;
let barberA: string;
let barberB: string;
let customerId: string;

beforeAll(async () => {
  await resetAndMigrate(pool, db);
});

afterAll(async () => {
  await pool.end();
});

beforeEach(async () => {
  await truncateAll(pool);
  const [service] = await db
    .insert(services)
    .values({ name: "Haircut", durationMinutes: 30, priceCents: 3500 })
    .returning();
  const [a, b] = await db
    .insert(barbers)
    .values([{ name: "Barber A" }, { name: "Barber B" }])
    .returning();
  const [customer] = await db
    .insert(customers)
    .values({ name: "Test Customer", email: "test@example.com" })
    .returning();
  serviceId = service.id;
  barberA = a.id;
  barberB = b.id;
  customerId = customer.id;
});

function booking(
  barberId: string,
  startsAt: string,
  endsAt: string,
  extra: Partial<typeof appointments.$inferInsert> = {},
): typeof appointments.$inferInsert {
  return {
    barberId,
    serviceId,
    customerId,
    source: "online",
    startsAt: new Date(startsAt),
    endsAt: new Date(endsAt),
    priceCents: 3500,
    ...extra,
  };
}

async function insertError(values: typeof appointments.$inferInsert) {
  try {
    await db.insert(appointments).values(values);
    return undefined;
  } catch (error) {
    return pgErrorCode(error);
  }
}

// Two concurrent inserts can each wait on the other's uncommitted overlapping
// row, and Postgres then aborts one with a deadlock instead of an exclusion
// violation. Retrying it lets it see the committed row and fail with 23P01.
async function insertRetryingDeadlocks(
  values: typeof appointments.$inferInsert,
  maxAttempts = 5,
) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await db.insert(appointments).values(values);
    } catch (error) {
      if (pgErrorCode(error) !== DEADLOCK_DETECTED || attempt >= maxAttempts) {
        throw error;
      }
    }
  }
}

describe("appointments double-booking rule", () => {
  it("lets exactly one of many simultaneous overlapping bookings win", async () => {
    const attempts = Array.from({ length: 10 }, (_, i) =>
      // Different but overlapping ranges around 15:00 UTC.
      insertRetryingDeadlocks(
        booking(barberA, `2027-03-10T15:0${i}:00Z`, `2027-03-10T15:3${i}:00Z`),
      ),
    );

    const results = await Promise.allSettled(attempts);
    const won = results.filter((r) => r.status === "fulfilled");
    const lost = results.filter(
      (r): r is PromiseRejectedResult => r.status === "rejected",
    );

    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(9);
    for (const failure of lost) {
      expect(pgErrorCode(failure.reason)).toBe(EXCLUSION_VIOLATION);
    }

    const rows = await db.select().from(appointments);
    expect(rows).toHaveLength(1);
  });

  it("allows back-to-back bookings", async () => {
    await db
      .insert(appointments)
      .values(booking(barberA, "2027-03-10T15:00:00Z", "2027-03-10T15:30:00Z"));
    expect(
      await insertError(
        booking(barberA, "2027-03-10T15:30:00Z", "2027-03-10T16:00:00Z"),
      ),
    ).toBeUndefined();
  });

  it("rejects a booking inside another one", async () => {
    await db
      .insert(appointments)
      .values(booking(barberA, "2027-03-10T15:00:00Z", "2027-03-10T16:00:00Z"));
    expect(
      await insertError(
        booking(barberA, "2027-03-10T15:15:00Z", "2027-03-10T15:45:00Z"),
      ),
    ).toBe(EXCLUSION_VIOLATION);
  });

  it("ignores cancelled appointments, so the slot reopens", async () => {
    await db.insert(appointments).values(
      booking(barberA, "2027-03-10T15:00:00Z", "2027-03-10T15:30:00Z", {
        status: "cancelled",
      }),
    );
    expect(
      await insertError(
        booking(barberA, "2027-03-10T15:00:00Z", "2027-03-10T15:30:00Z"),
      ),
    ).toBeUndefined();
  });

  it("still blocks the slot for a completed appointment", async () => {
    await db.insert(appointments).values(
      booking(barberA, "2027-03-10T15:00:00Z", "2027-03-10T15:30:00Z", {
        status: "completed",
      }),
    );
    expect(
      await insertError(booking(barberA, "2027-03-10T15:10:00Z", "2027-03-10T15:40:00Z")),
    ).toBe(EXCLUSION_VIOLATION);
  });

  it("ignores a no-show, so its time can be used again", async () => {
    await db.insert(appointments).values(
      booking(barberA, "2027-03-10T15:00:00Z", "2027-03-10T15:30:00Z", {
        status: "no_show",
      }),
    );
    expect(
      await insertError(booking(barberA, "2027-03-10T15:10:00Z", "2027-03-10T15:40:00Z")),
    ).toBeUndefined();
  });

  it("lets different barbers work at the same time", async () => {
    await db
      .insert(appointments)
      .values(booking(barberA, "2027-03-10T15:00:00Z", "2027-03-10T15:30:00Z"));
    expect(
      await insertError(
        booking(barberB, "2027-03-10T15:00:00Z", "2027-03-10T15:30:00Z"),
      ),
    ).toBeUndefined();
  });

  it("protects walk-ins with the same rule", async () => {
    await db
      .insert(appointments)
      .values(booking(barberA, "2027-03-10T15:00:00Z", "2027-03-10T15:30:00Z"));
    expect(
      await insertError(
        booking(barberA, "2027-03-10T15:15:00Z", "2027-03-10T15:45:00Z", {
          source: "walk_in",
          customerId: null,
          walkInName: "Walk-in",
        }),
      ),
    ).toBe(EXCLUSION_VIOLATION);
  });
});

describe("appointments check constraints", () => {
  it("rejects an online booking without a customer", async () => {
    expect(
      await insertError(
        booking(barberA, "2027-03-10T15:00:00Z", "2027-03-10T15:30:00Z", {
          customerId: null,
        }),
      ),
    ).toBe(CHECK_VIOLATION);
  });

  it("accepts a walk-in without a customer", async () => {
    expect(
      await insertError(
        booking(barberA, "2027-03-10T15:00:00Z", "2027-03-10T15:30:00Z", {
          source: "walk_in",
          customerId: null,
          walkInName: "Walk-in",
        }),
      ),
    ).toBeUndefined();
  });

  it("rejects an end time before the start", async () => {
    expect(
      await insertError(
        booking(barberA, "2027-03-10T15:30:00Z", "2027-03-10T15:00:00Z"),
      ),
    ).toBe(CHECK_VIOLATION);
  });

  it("rejects a manage token hash that is not SHA-256 hex", async () => {
    expect(
      await insertError(
        booking(barberA, "2027-03-10T15:00:00Z", "2027-03-10T15:30:00Z", {
          manageTokenHash: "not-a-hash",
        }),
      ),
    ).toBe(CHECK_VIOLATION);
  });
});
