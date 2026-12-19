// `pnpm db:app-login`: creates the app's database login (or, with --reset,
// gives it a new password) on the database in DATABASE_URL_UNPOOLED, the same
// one `pnpm db:migrate` changes. The password is printed once and stored
// nowhere. See docs/deploy.md.
import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { Client } from "pg";
import { APP_LOGIN_ROLE, createAppLogin } from "./app-login.ts";
import { describeDbTarget } from "./db-target.ts";

async function main() {
  const reset = process.argv.includes("--reset");
  const { host, pooled } = describeDbTarget(process.env.DATABASE_URL_UNPOOLED);
  if (pooled) {
    throw new Error("DATABASE_URL_UNPOOLED must be the direct host, without -pooler");
  }

  console.log(`Target host: ${host}`);
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const action = reset ? "Reset the password of" : "Create";
  const answer = await prompt.question(`${action} login "${APP_LOGIN_ROLE}" here? (y/N) `);
  prompt.close();
  if (answer.trim().toLowerCase() !== "y") {
    console.log("Nothing changed.");
    return;
  }

  const password = randomBytes(32).toString("base64url");
  const client = new Client({ connectionString: process.env.DATABASE_URL_UNPOOLED });
  await client.connect();
  try {
    const result = await createAppLogin(client, {
      loginName: APP_LOGIN_ROLE,
      password,
      reset,
    });
    console.log(result === "created" ? "Login created." : "Password reset.");
  } finally {
    await client.end();
  }

  console.log("This password is shown only once:");
  console.log(`  ${password}`);
  console.log(
    `In DATABASE_URL (the pooled string), use user "${APP_LOGIN_ROLE}" with this password.`,
  );
}

main().catch((error: unknown) => {
  // Print only the message: errors from pg can include connection details.
  console.error("Failed:", error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
});
