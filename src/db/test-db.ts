// Helpers for database integration tests (*.db.test.ts, run by `pnpm test:db`).
// Every connection goes through the guard, so tests can only reach a local
// throwaway Postgres. See docs/testing.md.
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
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
    TRUNCATE appointments, customers, time_off, working_hours,
      barber_services, barbers, services RESTART IDENTITY CASCADE;
  `);
}

/** Postgres error code (SQLSTATE), also when Drizzle wraps the error. */
export function pgErrorCode(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current; depth++) {
    if (typeof current === "object" && current !== null && "code" in current) {
      const code = (current as { code: unknown }).code;
      if (typeof code === "string") return code;
    }
    current =
      typeof current === "object" && current !== null && "cause" in current
        ? (current as { cause: unknown }).cause
        : undefined;
  }
  return undefined;
}
