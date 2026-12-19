import { defineConfig } from "vitest/config";

// Database integration tests (`pnpm test:db`). They need the local test
// database from docker-compose.yml, or the Postgres service in CI.
// See docs/testing.md.
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.db.test.ts"],
    // One file at a time: every file resets the same database.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
