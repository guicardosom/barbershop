// `pnpm db:target`: shows which host `pnpm db:migrate` would change. It loads
// the environment the same way (a variable set in the terminal wins over
// .env.local) and connects to nothing.
import { describeDbTarget } from "./db-target.ts";

try {
  const { host, pooled } = describeDbTarget(process.env.DATABASE_URL_UNPOOLED);
  console.log(`Host:   ${host}`);
  console.log(
    pooled
      ? "Pooled: yes (migrations need the direct host, without -pooler)"
      : "Pooled: no (direct)",
  );
  if (pooled) process.exitCode = 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : "Check failed");
  process.exitCode = 1;
}
