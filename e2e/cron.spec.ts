import { expect, test } from "@playwright/test";
import { E2E_CRON_SECRET } from "./support/env";

test("the daily email job runs only for the scheduler", async ({ request }) => {
  const refused = await request.get("/api/cron/emails");
  expect(refused.status()).toBe(401);

  const allowed = await request.get("/api/cron/emails", {
    headers: { Authorization: `Bearer ${E2E_CRON_SECRET}` },
  });
  expect(allowed.status()).toBe(200);
  expect(await allowed.json()).toMatchObject({ reminders: expect.any(Number), emails: {}, erased: {} });
});
