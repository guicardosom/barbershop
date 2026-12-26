// Automated WCAG 2.1 A and AA checks with axe on the main screens and the error
// states. Axe finds only part of the problems: keyboard use and screen reader
// wording are checked by hand (docs/testing.md).
import AxeBuilder from "@axe-core/playwright";
import { readFileSync, statSync } from "node:fs";
import type { Page } from "@playwright/test";
import {
  BARBER_IDS,
  bookElsewhere,
  deactivateBarber,
  useUpBookingLimit,
  withOwner,
} from "./support/db";
import {
  alertWithText,
  bookButton,
  chooseBarber,
  chooseService,
  fillDetails,
  findDayWithTimes,
  heading,
  noHorizontalScroll,
  pickTime,
  setTurnstileMode,
  stubTurnstile,
  toDetails,
} from "./support/flow";
import { expect, test } from "./support/test";

async function expectNoViolations(page: Page) {
  await noHorizontalScroll(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .exclude("nextjs-portal")
    .analyze();
  const summary = violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(" ")}`);
  expect(summary, "accessibility violations").toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await stubTurnstile(page, "pass");
});

test("home page at 360 x 640", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto("/");
  const status = page.getByRole("status");
  await expect(status).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("link", { name: "Book an appointment" })).toBeInViewport({ ratio: 1 });
  await noHorizontalScroll(page);
  await expectNoViolations(page);

  // The longest status there is stays on one line. The real one follows the clock.
  const height = await status.locator("p").evaluate((p) => {
    p.innerHTML = "<strong>Closed</strong>, opens Wednesday at 9 am";
    return p.getBoundingClientRect().height;
  });
  expect(height, "status wraps").toBeLessThan(30);
});

test("service, barber and time screens", async ({ page }) => {
  await page.goto("/book");
  await expect(heading(page)).toHaveText("Choose a service");
  await expectNoViolations(page);

  await chooseService(page);
  await expectNoViolations(page);

  await chooseBarber(page);
  await expectNoViolations(page); // today, whether or not it has times
  await findDayWithTimes(page);
  await pickTime(page);
  await expectNoViolations(page);
});

test("details screen, with field errors, and the filled form", async ({ page }) => {
  await toDetails(page);
  await expectNoViolations(page);
  await bookButton(page).click();
  await expect(alertWithText(page, "Fix 2 things to continue")).toBeVisible();
  await expectNoViolations(page);
  await fillDetails(page);
  await expectNoViolations(page);
});

test("confirmation and not-found pages", async ({ page }) => {
  await toDetails(page);
  await fillDetails(page);
  await bookButton(page).click();
  await expect(heading(page)).toHaveText("You're booked");
  await expectNoViolations(page);

  await page.goto("/book/confirmed/not-a-real-token");
  await expect(heading(page)).toHaveText("Page not found");
  await expectNoViolations(page);
});

test("slot taken, unavailable and too many attempts", async ({ page }) => {
  const time = await toDetails(page, { barber: "Marco" });
  await fillDetails(page);
  await bookElsewhere(BARBER_IDS.marco, time.startsAt);
  await bookButton(page).click();
  await expect(page.getByText("That time was just taken")).toBeVisible();
  await expectNoViolations(page);

  // Back to the details, then too many attempts.
  await page.locator("input[name=time]").first().locator("..").click();
  await page.getByRole("button", { name: "Continue" }).click();
  await useUpBookingLimit();
  await bookButton(page).click();
  await expect(alertWithText(page, "Too many attempts")).toBeVisible();
  await expectNoViolations(page);
});

test("a barber who is no longer available", async ({ page }) => {
  await toDetails(page, { barber: "Dana" });
  await fillDetails(page);
  await deactivateBarber(BARBER_IDS.dana);
  await bookButton(page).click();
  await expect(page.getByText("That service or barber is no longer available")).toBeVisible();
  await expectNoViolations(page);
});

test("bot check failure", async ({ page }) => {
  await stubTurnstile(page, "fail");
  await toDetails(page);
  await expect(alertWithText(page, "The bot check did not work")).toBeVisible();
  await expectNoViolations(page);
  await setTurnstileMode(page, "challenge");
  await page.getByRole("button", { name: "Try the bot check again" }).click();
  await expect(page.getByText("Please complete the bot check below.")).toBeVisible();
  await expectNoViolations(page);
});

test("the first Tab reaches the skip link, which leads past the header", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Book an appointment" })).toBeFocused();
});

test("a page that fails shows the error page, and logs no query", async ({ page }) => {
  const rename = (from: string, to: string) =>
    withOwner((client) => client.query(`ALTER TABLE ${from} RENAME TO ${to}`));
  const log = ".e2e/server-errors.log";
  const logged = () => readFileSync(log).subarray(from).toString();
  const from = statSync(log, { throwIfNoEntry: false })?.size ?? 0;
  await rename("services", "services_hidden");
  try {
    await page.goto("/book");
    await expect(heading(page)).toHaveText("Something went wrong");
    await expect(heading(page)).toBeFocused();
    await expectNoViolations(page);
  } finally {
    await rename("services_hidden", "services");
  }
  // Next.js logs this failure itself (D-105). The missing table is Postgres 42P01.
  await expect.poll(logged).toContain("Database query failed (Postgres 42P01)");
  expect(logged()).not.toMatch(/Failed query|params:|duration_minutes/);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(heading(page)).toHaveText("Choose a service");
});
