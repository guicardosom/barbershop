// Cancel and reschedule by the private link (F7), at 360 px. The email is the
// one the Resend stub recorded.
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { BARBER_IDS, bookElsewhere, deactivateService, HAIRCUT_ID, moveOnlyBooking } from "./support/db";
import {
  alertWithText,
  bookButton,
  fillDetails,
  findDayWithTimes,
  heading,
  noHorizontalScroll,
  pickTime,
  stubTurnstile,
  toDetails,
} from "./support/flow";
import { expect, test } from "./support/test";

type Sent = { subject: string; text: string };
const sent = (): Sent[] => {
  try {
    return readFileSync(".e2e/sent-emails.jsonl", "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as Sent);
  } catch {
    return [];
  }
};

/** Waits for an email sent after `from` whose subject matches. */
async function emailAfter(from: number, subject: RegExp) {
  await expect.poll(() => sent().slice(from).some((e) => subject.test(e.subject))).toBe(true);
  return sent()
    .slice(from)
    .find((e) => subject.test(e.subject))!;
}

async function check(page: Page) {
  await noHorizontalScroll(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .exclude("nextjs-portal")
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
}

/** Books a haircut with Marco and returns the manage page's path. */
async function book(page: Page) {
  await stubTurnstile(page, "pass");
  // Far enough ahead that online changes are still open.
  await toDetails(page, { barber: "Marco", timeIndex: 5 });
  await fillDetails(page);
  const from = sent().length;
  await bookButton(page).click();
  await expect(heading(page)).toHaveText("You're booked");
  // It is sent after the response, and would be skipped if the booking moved first.
  await emailAfter(from, /^Your booking is confirmed/);
  await moveOnlyBooking(3 * 24 * 60);
  const token = new URL(page.url()).pathname.split("/").pop()!;
  return `/book/manage/${token}`;
}

/** From the manage page to the review screen, with Dana. */
async function toReview(page: Page) {
  await page.getByRole("button", { name: "Reschedule" }).click();
  await expect(heading(page)).toHaveText("Choose a barber");
  await expect(page.getByText("Your current barber")).toBeVisible();
  await check(page);
  await page.getByRole("radio", { name: /^Dana/ }).check({ force: true });
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(heading(page)).toHaveText("Pick a day and time");
  await findDayWithTimes(page);
  const time = await pickTime(page, 1);
  await check(page);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(heading(page)).toHaveText("Confirm your new time");
  return time;
}

test("reschedule, then cancel, from the emailed link", async ({ page }) => {
  const from = sent().length;
  await book(page);
  await check(page);
  const confirmation = await emailAfter(from, /^Your booking is confirmed/);
  const link = confirmation.text.match(/https?:\/\/\S+\/book\/manage\/\S+/)![0];

  await page.goto(link);
  await expect(heading(page)).toHaveText("Your booking");
  await check(page);

  const time = await toReview(page);
  await check(page);
  await page.getByRole("button", { name: "Confirm new time" }).click();
  await expect(heading(page)).toHaveText("Booking rescheduled");
  await expect(page.getByText("Previously:")).toBeVisible();
  await check(page);
  const moved = await emailAfter(from, /^Your booking has moved/);
  expect(moved.text).toContain("Barber: Dana");
  expect(moved.text).toContain("Previously: Marco");

  await page.getByRole("link", { name: "Change or cancel" }).click();
  await expect(heading(page)).toHaveText("Your booking");
  await expect(page.getByText(`${time.start} –`)).toBeVisible();

  await page.getByRole("button", { name: "Cancel booking" }).click();
  await expect(heading(page)).toHaveText("Cancel this booking?");
  await check(page);
  // The browser's Back leaves the question without cancelling.
  await page.goBack();
  await expect(heading(page)).toHaveText("Your booking");
  await page.getByRole("button", { name: "Cancel booking" }).click();
  await page.getByRole("button", { name: "Yes, cancel booking" }).click();
  await expect(heading(page)).toHaveText("Booking cancelled");
  await check(page);
  await emailAfter(from, /^Your booking is cancelled/);

  await page.reload();
  await expect(heading(page)).toHaveText("This booking was cancelled");
  await check(page);

  // The saved confirmation page leads there too.
  await page.goto(page.url().replace("/book/manage/", "/book/confirmed/"));
  await expect(heading(page)).toHaveText("This booking was cancelled");
});

test("a time taken meanwhile, and a booking that changed in another tab", async ({ page, context }) => {
  const path = await book(page);
  await page.goto(path);
  const time = await toReview(page);
  await bookElsewhere(BARBER_IDS.dana, time.startsAt);
  await page.getByRole("button", { name: "Confirm new time" }).click();
  await expect(heading(page)).toHaveText("Pick a day and time");
  await expect(alertWithText(page, "That time was just taken")).toBeVisible();
  await check(page);
  // Back does not return to confirming the time that was refused.
  await page.goBack();
  await expect(heading(page)).toHaveText("Pick a day and time");

  await pickTime(page, 2);
  await page.getByRole("button", { name: "Continue" }).click();
  const other = await context.newPage();
  await other.goto(`${path}?view=cancel`);
  await other.getByRole("button", { name: "Yes, cancel booking" }).click();
  await expect(heading(other)).toHaveText("Booking cancelled");

  await page.getByRole("button", { name: "Confirm new time" }).click();
  await expect(alertWithText(page, "This booking has changed")).toBeVisible();
  await check(page);
  await page.getByRole("button", { name: "Reload page" }).click();
  await expect(heading(page)).toHaveText("This booking was cancelled");
});

test("too late, past, and a service that is gone", async ({ page }) => {
  const path = await book(page);

  await moveOnlyBooking(60);
  await page.goto(`${path}?view=time`);
  await expect(page.getByText("Online changes are closed")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reschedule" })).toHaveCount(0);
  await check(page);

  await moveOnlyBooking(-60);
  await page.reload();
  await expect(heading(page)).toHaveText("This appointment has passed");
  await check(page);

  await moveOnlyBooking(3 * 24 * 60);
  await deactivateService(HAIRCUT_ID);
  await page.goto(path);
  await expect(page.getByText("This booking can't be moved online")).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel booking" })).toBeVisible();
  await check(page);
});

test("the private page sends no referrer and is not cached; a wrong link says nothing", async ({ page }) => {
  const response = await page.goto(`/book/manage/${"a".repeat(43)}`);
  expect(response!.headers()["referrer-policy"]).toBe("no-referrer");
  expect(response!.headers()["x-robots-tag"]).toContain("noindex");
  await expect(heading(page)).toHaveText("Page not found");
});
