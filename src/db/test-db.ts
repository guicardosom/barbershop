// Helpers for database integration tests (*.db.test.ts, run by `pnpm test:db`).
// Every connection goes through the guard, so tests can only reach a local
// throwaway Postgres. See docs/testing.md.
import { randomBytes } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { createAppLogin } from "./app-login";
import * as schema from "./schema";
import { assertSafeTestDatabaseUrl } from "./test-db-guard";

export function createTestDb() {
  const connectionString = assertSafeTestDatabaseUrl(
    process.env.TEST_DATABASE_URL,
  );
  // Enough connections to fire concurrent inserts.
  const pool = new Pool({ connectionString, max: 20 });
  const db = drizzle(pool, { schema });
  return { pool, db };
}

export type TestDb = ReturnType<typeof createTestDb>["db"];

/** Drops everything, then applies all migrations from ./drizzle. */
export async function resetAndMigrate(pool: Pool, db: TestDb) {
  await pool.query(`
    DROP SCHEMA IF EXISTS drizzle CASCADE;
    DROP SCHEMA IF EXISTS public CASCADE;
    CREATE SCHEMA public;
  `);
  await migrate(db, { migrationsFolder: "drizzle" });
}

/** Removes all rows but keeps the schema. */
export async function truncateAll(pool: Pool) {
  await pool.query(`
    TRUNCATE emails, appointments, customers, time_off, working_hours,
      barber_services, barbers, services, rate_limits,
      "user", session, account, verification RESTART IDENTITY CASCADE;
  `);
}

export { pgErrorCode } from "./pg-error";

/**
 * A database as the app sees it: a temporary login in the "barbershop_app"
 * role, so tests prove the code works with the limited permissions. Call
 * close() in afterAll; it also drops the login.
 */
export async function createAppLoginDb(ownerPool: Pool, loginName: string) {
  const password = randomBytes(32).toString("base64url");
  // Roles outlive the schema reset, so remove one from an earlier run.
  await ownerPool.query(`DROP ROLE IF EXISTS ${loginName}`);
  const client = await ownerPool.connect();
  try {
    await createAppLogin(client, { loginName, password });
  } finally {
    client.release();
  }
  const url = new URL(assertSafeTestDatabaseUrl(process.env.TEST_DATABASE_URL));
  url.username = loginName;
  url.password = password;
  const pool = new Pool({ connectionString: url.toString(), max: 20 });
  const db = drizzle(pool, { schema });
  return {
    pool,
    db,
    async close() {
      await pool.end();
      await ownerPool.query(`DROP ROLE IF EXISTS ${loginName}`);
    },
  };
}
