// `pnpm db:target`: shows which host `pnpm db:migrate` would change. It loads
// the environment the same way (a variable set in the terminal wins over
// .env.local) and connects to nothing.
//
// `pnpm db:target --app` shows the host of DATABASE_URL instead, which the app
// and `pnpm db:seed` use. Check it before seeding. Neither prints credentials.
import { describeDbTarget } from "./db-target.ts";

const forApp = process.argv.includes("--app");
const name = forApp ? "DATABASE_URL" : "DATABASE_URL_UNPOOLED";

try {
  const { host, pooled } = describeDbTarget(process.env[name], name);
  console.log(`Variable: ${name}`);
  console.log(`Host:     ${host}`);
  if (forApp) {
    console.log(pooled ? "Pooled:   yes" : "Pooled:   no (direct)");
  } else {
    console.log(
      pooled
        ? "Pooled:   yes (migrations need the direct host, without -pooler)"
        : "Pooled:   no (direct)",
    );
    if (pooled) process.exitCode = 1;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : "Check failed");
  process.exitCode = 1;
}
