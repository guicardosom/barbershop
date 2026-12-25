// `pnpm staff:owner`: creates the owner's account (or, with --reset, gives it a
// new password) on the database in DATABASE_URL_UNPOOLED, the same one
// `pnpm db:migrate` changes. The app's own login may not do this. The password
// is printed once and stored nowhere. See docs/deploy.md.
import { createInterface } from "node:readline/promises";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { z } from "zod";
import { describeDbTarget } from "../db/db-target.ts";
import { PG, pgErrorInfo } from "../db/pg-error.ts";
import * as schema from "../db/schema.ts";
import { createOwner, resetOwnerPassword, type OwnerResult } from "./accounts.ts";

async function main() {
  const reset = process.argv.includes("--reset");
  const { host, pooled } = describeDbTarget(process.env.DATABASE_URL_UNPOOLED);
  if (pooled) {
    throw new Error("DATABASE_URL_UNPOOLED must be the direct host, without -pooler");
  }
  console.log(`Target host: ${host}`);

  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const client = new Client({ connectionString: process.env.DATABASE_URL_UNPOOLED });
  try {
    const email = z.email().safeParse((await prompt.question("Owner's email: ")).trim().toLowerCase());
    if (!email.success) throw new Error("That is not an email address.");

    await client.connect();
    const db = drizzle(client, { schema });

    let name = "";
    let barberId: string | undefined;
    if (!reset) {
      name = (await prompt.question("Owner's name: ")).trim();
      if (!name) throw new Error("A name is needed.");
      const free = (await db.select().from(schema.barbers)).filter((b) => !b.userId);
      if (free.length > 0) {
        console.log("If the owner also cuts hair, choose their barber. Otherwise press Enter.");
        free.forEach((b, i) => console.log(`  ${i + 1}. ${b.name}`));
        const choice = (await prompt.question("Barber number: ")).trim();
        if (choice) {
          barberId = free[Number(choice) - 1]?.id;
          if (!barberId) throw new Error("No barber with that number.");
        }
      }
    }

    const action = reset ? "Reset the password of" : "Create";
    const answer = await prompt.question(`${action} the owner account ${email.data} on ${host}? (y/N) `);
    if (answer.trim().toLowerCase() !== "y") {
      console.log("Nothing changed.");
      return;
    }

    const result: OwnerResult = reset
      ? await resetOwnerPassword(db, email.data)
      : await createOwner(db, { email: email.data, name, barberId });

    console.log(result.status === "created" ? "Owner account created." : "Password reset.");
    console.log("This password is shown only once. Sign in, then change it:");
    console.log(`  ${result.password}`);
  } finally {
    prompt.close();
    await client.end();
  }
}

main().catch((error: unknown) => {
  // Database errors can quote row values, so only their code is printed.
  const { code } = pgErrorInfo(error);
  if (code === PG.UNIQUE_VIOLATION) console.error("Failed: that email already has an account.");
  else if (code) console.error(`Failed: database error ${code}.`);
  else console.error("Failed:", error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
});
