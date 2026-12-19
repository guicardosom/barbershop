import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // Database tests need Postgres and run separately with `pnpm test:db`.
    exclude: ["src/**/*.db.test.ts", "**/node_modules/**"],
  },
});
