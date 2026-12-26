import { defineConfig, devices } from "@playwright/test";
import {
  E2E_AUTH_SECRET,
  E2E_BASE_URL,
  E2E_CRON_SECRET,
  E2E_MANAGE_TOKEN_SECRET,
  E2E_PORT,
  E2E_RATE_LIMIT_SECRET,
  TURNSTILE_TEST_SECRET,
  TURNSTILE_TEST_SITE_KEY,
  e2eUrls,
} from "./e2e/support/env";

const isCI = !!process.env.CI;

// The tests run against their own server, on their own port, with their own
// database (barbershop_e2e, recreated before every run by e2e/global-setup.ts).
// They never reuse a server that is already running: that one could be a dev
// server connected to the real development database.
const mobile = { ...devices["Desktop Chrome"], viewport: { width: 360, height: 800 }, hasTouch: true };

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  // One shared database and one shared rate limit key: tests run one at a time.
  fullyParallel: false,
  workers: 1,
  forbidOnly: isCI,
  // No retries, in CI too: a test that fails once is a flaky test, and a retry
  // would hide it.
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: isCI ? "github" : "list",
  use: {
    baseURL: E2E_BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "mobile",
      use: mobile,
      testIgnore: ["**/desktop.spec.ts", "**/timezone.spec.ts"],
    },
    {
      // The same booking and Back tests with the browser set to another time zone.
      name: "other-timezone",
      use: { ...mobile, timezoneId: "Pacific/Auckland" },
      testMatch: ["**/booking.spec.ts", "**/back.spec.ts", "**/timezone.spec.ts"],
    },
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } },
      testMatch: ["**/desktop.spec.ts"],
    },
  ],
  webServer: {
    // The tests run against the production build, like CI and like what ships.
    // The dev server is faster to start (E2E_DEV=1) but reloads the whole page
    // after some server actions, which drops the form's state mid-test.
    command: process.env.E2E_DEV
      ? `pnpm dev -p ${E2E_PORT}`
      : `pnpm build && pnpm start -p ${E2E_PORT}`,
    url: E2E_BASE_URL,
    // The home page, not /api/health: Playwright starts the server before the
    // global setup creates the database.
    reuseExistingServer: false,
    timeout: 240_000,
    env: {
      DATABASE_URL: e2eUrls().app,
      MANAGE_TOKEN_SECRET: E2E_MANAGE_TOKEN_SECRET,
      RATE_LIMIT_SECRET: E2E_RATE_LIMIT_SECRET,
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: TURNSTILE_TEST_SITE_KEY,
      TURNSTILE_SECRET_KEY: TURNSTILE_TEST_SECRET,
      // Set here so a real key in .env.local is never used: the stub answers.
      RESEND_API_KEY: "e2e-not-a-key",
      CRON_SECRET: E2E_CRON_SECRET,
      BETTER_AUTH_SECRET: E2E_AUTH_SECRET,
      EMAIL_FROM: "shop@example.com",
      APP_URL: E2E_BASE_URL,
      // Answers Cloudflare's siteverify and Resend locally.
      NODE_OPTIONS:
        `${process.env.NODE_OPTIONS ?? ""} --require ./e2e/support/siteverify-stub.cjs --require ./e2e/support/resend-stub.cjs --require ./e2e/support/stderr-record.cjs`.trim(),
    },
  },
});
