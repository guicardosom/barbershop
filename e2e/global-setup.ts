// Runs once before the tests: drops and recreates the barbershop_e2e database,
// applies the migrations, creates the app's limited login and seeds the shop.
// The server under test connects as that login, so the tests also prove the
// app works with its limited permissions. See docs/testing.md.
import { execFileSync } from "node:child_process";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { createOwner } from "../src/auth/accounts";
import { createAppLogin } from "../src/db/app-login";
import * as schema from "../src/db/schema";
import { E2E_DB_NAME, E2E_OWNER_EMAIL, e2eUrls } from "./support/env";

export default async function globalSetup() {
  const urls = e2eUrls();

  const admin = new Client({ connectionString: urls.admin });
  await admin.connect();
  try {
    await admin.query(`DROP DATABASE IF EXISTS ${E2E_DB_NAME} WITH (FORCE)`);
    await admin.query(`DROP ROLE IF EXISTS ${admin.escapeIdentifier(urls.login.loginName)}`);
    await admin.query(`CREATE DATABASE ${E2E_DB_NAME}`);
  } finally {
    await admin.end();
  }

  const owner = new Client({ connectionString: urls.owner });
  await owner.connect();
  try {
    await migrate(drizzle(owner), { migrationsFolder: "drizzle" });
    await createAppLogin(owner, urls.login);
  } finally {
    await owner.end();
  }

  // The seed runs as the app's login, like it does against Neon.
  execFileSync(
    process.execPath,
    ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "src/db/seed.ts"],
    { env: { ...process.env, DATABASE_URL: urls.app }, stdio: "pipe" },
  );

  // The owner's account, made the way `pnpm staff:owner` makes it. The tests
  // read its password from the environment.
  const staffOwner = new Client({ connectionString: urls.owner });
  await staffOwner.connect();
  try {
    const result = await createOwner(drizzle(staffOwner, { schema }), {
      email: E2E_OWNER_EMAIL,
      name: "Olive Owner",
    });
    if (result.status !== "created") throw new Error("The e2e owner was not created.");
    process.env.E2E_OWNER_PASSWORD = result.password;
  } finally {
    await staffOwner.end();
  }
}
