// The app's database role can work with rows but cannot change the schema.
// Runs against the local test database only (see docs/testing.md).
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { APP_GROUP_ROLE, createAppLogin } from "./app-login";
import { createTestDb, pgErrorCode, resetAndMigrate } from "./test-db";
import { assertSafeTestDatabaseUrl } from "./test-db-guard";

const INSUFFICIENT_PRIVILEGE = "42501";
const EXCLUSION_VIOLATION = "23P01";
const LOGIN = "barbershop_test_web";

// What the app may do, table by table. A new table fails the first test until
// it is listed here and granted in a migration. Grants are table-wide, so a
// new column needs none. Keep UPDATE on barbers: booking locks the barber's
// row with SELECT ... FOR UPDATE, which needs it (src/booking/queries.ts).
// src/booking/create-booking.db.test.ts runs all booking code as this role.
const EXPECTED: Record<string, string[]> = {
  account: ["SELECT", "INSERT", "UPDATE"],
  appointments: ["SELECT", "INSERT", "UPDATE"],
  barber_services: ["SELECT", "INSERT", "DELETE"],
  barbers: ["SELECT", "INSERT", "UPDATE"],
  customers: ["SELECT", "INSERT", "UPDATE"],
  emails: ["SELECT", "INSERT", "UPDATE"],
  rate_limits: ["SELECT", "INSERT", "UPDATE", "DELETE"],
  services: ["SELECT", "INSERT", "UPDATE"],
  session: ["SELECT", "INSERT", "DELETE"],
  time_off: ["SELECT", "INSERT", "UPDATE", "DELETE"],
  user: ["SELECT", "INSERT", "DELETE"],
  verification: [],
  working_hours: ["SELECT", "INSERT", "UPDATE", "DELETE"],
};
const PRIVILEGES = [
  "SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER",
];

const { pool, db } = createTestDb();
const password = randomBytes(32).toString("base64url");
const appUrl = new URL(assertSafeTestDatabaseUrl(process.env.TEST_DATABASE_URL));
appUrl.username = LOGIN;
appUrl.password = password;
const app = new Client({ connectionString: appUrl.toString() });

async function asOwner<T>(work: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

beforeAll(async () => {
  await resetAndMigrate(pool, db);
  // Roles outlive the schema reset, so remove the one from an earlier run.
  await pool.query(`DROP ROLE IF EXISTS ${LOGIN}`);
  await asOwner((client) => createAppLogin(client, { loginName: LOGIN, password }));
  await app.connect();
});

afterAll(async () => {
  await app.end();
  await pool.query(`DROP ROLE IF EXISTS ${LOGIN}`);
  await pool.end();
});

async function errorCode(statement: string) {
  try {
    await app.query(statement);
  } catch (error) {
    return pgErrorCode(error);
  }
  return "no error";
}

describe("app database role", () => {
  it("has exactly the listed permissions on every table", async () => {
    const { rows } = await pool.query<{ table: string; privilege: string; allowed: boolean }>(
      `SELECT t.tablename AS table, p AS privilege,
              has_table_privilege($1, format('public.%I', t.tablename), p) AS allowed
       FROM pg_tables t CROSS JOIN unnest($2::text[]) AS p
       WHERE t.schemaname = 'public'`,
      [APP_GROUP_ROLE, PRIVILEGES],
    );
    const actual: Record<string, string[]> = {};
    for (const row of rows) {
      actual[row.table] ??= [];
      if (row.allowed) actual[row.table].push(row.privilege);
    }
    const sorted = (map: Record<string, string[]>) =>
      Object.fromEntries(Object.entries(map).map(([k, v]) => [k, [...v].sort()]));
    expect(sorted(actual)).toEqual(sorted(EXPECTED));
  });

  it("belongs to the app role and nothing else", async () => {
    const { rows } = await pool.query(
      `SELECT g.rolname FROM pg_auth_members m
       JOIN pg_roles g ON g.oid = m.roleid
       JOIN pg_roles r ON r.oid = m.member
       WHERE r.rolname = $1`,
      [LOGIN],
    );
    expect(rows).toEqual([{ rolname: APP_GROUP_ROLE }]);
  });

  // The seed uses DATABASE_URL, so it must work with the app login. Twice, to
  // cover both the inserts and the updates.
  it("can run the seed script", async () => {
    const env = { ...process.env, DATABASE_URL: appUrl.toString() };
    const seed = () =>
      execFileSync(
        process.execPath,
        ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "src/db/seed.ts"],
        { env, stdio: "pipe" },
      );
    seed();
    seed();
    const { rows } = await app.query("SELECT count(*)::int AS n FROM barbers");
    expect(rows[0].n).toBe(3);
  });

  it("can book, and is still stopped by the no-overlap rule", async () => {
    const insert = `
      WITH c AS (
        INSERT INTO customers (name, email)
        VALUES ('Test Customer', 'test@example.com') RETURNING id
      )
      INSERT INTO appointments
        (barber_id, service_id, customer_id, source, starts_at, ends_at, price_cents)
      SELECT b.barber_id, b.service_id, c.id, 'online',
             '2027-01-05T15:00Z', '2027-01-05T15:30Z', 3500
      FROM c, (SELECT barber_id, service_id FROM barber_services LIMIT 1) b`;
    expect(await errorCode(insert)).toBe("no error");
    expect(await errorCode(insert)).toBe(EXCLUSION_VIOLATION);
  });

  it.each([
    "CREATE TABLE public.intruder (id int)",
    "ALTER TABLE appointments DROP CONSTRAINT appointments_no_overlap",
    "ALTER TABLE appointments ADD COLUMN intruder int",
    "DROP TABLE appointments",
    "TRUNCATE appointments",
    "DELETE FROM appointments",
    "CREATE SCHEMA intruder",
    "CREATE ROLE intruder",
    "SELECT * FROM drizzle.__drizzle_migrations",
  ])("refuses: %s", async (statement) => {
    expect(await errorCode(statement)).toBe(INSUFFICIENT_PRIVILEGE);
  });
});

describe("createAppLogin", () => {
  it("changes an existing login only with reset", async () => {
    await asOwner(async (client) => {
      await expect(createAppLogin(client, { loginName: LOGIN, password })).rejects.toThrow(
        /already exists/,
      );
      await expect(
        createAppLogin(client, { loginName: LOGIN, password, reset: true }),
      ).resolves.toBe("reset");
    });
  });

  it("refuses a login that has other roles", async () => {
    await pool.query(`GRANT pg_read_all_data TO ${LOGIN}`);
    try {
      await asOwner(async (client) => {
        await expect(
          createAppLogin(client, { loginName: LOGIN, password, reset: true }),
        ).rejects.toThrow(/more than app permissions/);
      });
    } finally {
      await pool.query(`REVOKE pg_read_all_data FROM ${LOGIN}`);
    }
  });
});
