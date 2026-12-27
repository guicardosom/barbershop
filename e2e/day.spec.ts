// The barber's day, walk-ins and time off (F8, F9), from the booking to the new
// barber, at phone and desktop width.
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { BARBER_IDS, bookElsewhere, withOwner } from "./support/db";
import { E2E_OWNER_EMAIL } from "./support/env";
import { bookButton, fillDetails, heading, stubTurnstile, toDetails } from "./support/flow";
import {
  button,
  checkScreen,
  input,
  link,
  otherBrowser,
  shownPassword,
  signIn,
} from "./support/staff";
import { expect, test } from "./support/test";

const BARBER_EMAIL = "marco@example.com";
const ownerPassword = () => process.env.E2E_OWNER_PASSWORD!;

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

async function emailAfter(from: number, subject: RegExp) {
  await expect.poll(() => sent().slice(from).some((e) => subject.test(e.subject))).toBe(true);
  return sent()
    .slice(from)
    .find((e) => subject.test(e.subject))!;
}

/** "January 8, 2027", the shop's date of an instant, as staff type it. */
const typedDate = (instant: Date) =>
  instant.toLocaleDateString("en-US", {
    timeZone: "America/Toronto",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

async function createMarco(owner: Page) {
  await owner.goto("/staff/accounts");
  await link(owner, "Create account for Marco").click();
  await input(owner, "Email").fill(BARBER_EMAIL);
  await button(owner, "Create account").click();
  await expect(heading(owner)).toHaveText("Account created");
  return shownPassword(owner);
}

test("a walk-in, a time off request, its approval and the customer's new barber", async ({
  page: customer,
  browser,
}) => {
  test.setTimeout(120_000);
  const owner = await otherBrowser(browser);
  await signIn(owner, E2E_OWNER_EMAIL, ownerPassword());
  const password = await createMarco(owner);

  // A customer books Marco.
  await stubTurnstile(customer, "pass");
  await toDetails(customer, { barber: "Marco", timeIndex: 5 });
  await fillDetails(customer);
  let from = sent().length;
  await bookButton(customer).click();
  await expect(heading(customer)).toHaveText("You're booked");
  await emailAfter(from, /^Your booking is confirmed/);
  const managePath = `/book/manage/${new URL(customer.url()).pathname.split("/").pop()}`;
  const booked = await withOwner(async (client) => {
    const { rows } = await client.query("SELECT starts_at FROM appointments");
    return rows[0].starts_at as Date;
  });

  // Marco's day: a walk-in, marked done, undone and removed.
  const marco = await otherBrowser(browser);
  await signIn(marco, BARBER_EMAIL, password);
  await checkScreen(marco);
  await link(marco, "Day view").click();
  await checkScreen(marco);
  await link(marco, "Add walk-in").click();
  await expect(heading(marco)).toHaveText("Add walk-in");
  await button(marco, "Add walk-in").click();
  await expect(marco.getByText("Choose a service.")).toBeVisible();
  await checkScreen(marco);
  await marco.getByRole("radio", { name: /^Haircut 30/ }).check({ force: true });
  await input(marco, "Name (optional)").fill("Walking Wally");
  // While it saves, nothing can be edited: the answer is about what was sent.
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await marco.route("**/staff/day/walk-in*", async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  await button(marco, "Add walk-in").click();
  await expect(input(marco, "Name (optional)")).toBeDisabled();
  answer();
  // Outside working hours it asks first. That depends on when the test runs.
  const anyway = button(marco, "Save anyway");
  const card = marco.getByRole("listitem").filter({ hasText: "Walking Wally" });
  await expect(anyway.or(card)).toBeVisible();
  if (await anyway.isVisible()) await anyway.click();
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: /^Done, Walking Wally/ }).click();
  await expect(card.getByRole("button", { name: /^Undo/ })).toBeVisible();
  await checkScreen(marco);
  await card.getByRole("button", { name: /^Undo/ }).click();
  await card.getByRole("link", { name: /^Remove, Walking Wally/ }).click();
  await expect(heading(marco)).toHaveText("Remove this walk-in?");
  await checkScreen(marco);
  await button(marco, "Yes, remove walk-in").click();
  await expect(heading(marco)).not.toHaveText("Remove this walk-in?");
  await expect(card).toHaveCount(0);

  // Marco asks for the day of the booking off.
  await marco.goto("/staff/time-off");
  await checkScreen(marco);
  await link(marco, "Request time off").click();
  await button(marco, "Send request").click();
  await expect(marco.getByText("Choose a start date.")).toBeVisible();
  await checkScreen(marco);
  await input(marco, "From date").fill(typedDate(booked));
  await input(marco, "To date").fill(typedDate(booked));
  from = sent().length;
  await button(marco, "Send request").click();
  await expect(heading(marco)).toHaveText("Request sent");
  await checkScreen(marco);
  const toOwner = await emailAfter(from, /^Time off request: Marco/);
  const reviewPath = new URL(/https?:\S+\/staff\/time-off\/\S+/.exec(toOwner.text)![0]).pathname;

  // The owner sees who is affected, and approves.
  await owner.goto("/staff");
  await expect(owner.getByText("1 time off request is waiting for you.")).toBeVisible();
  await checkScreen(owner);
  await link(owner, "Time off requests").click();
  await checkScreen(owner);
  await owner.goto(reviewPath);
  await expect(owner.getByRole("heading", { name: "1 booking needs a new barber" })).toBeVisible();
  await checkScreen(owner);
  from = sent().length;
  await button(owner, "Approve").click();
  await expect(heading(owner)).toHaveText("Time off requests");
  await expect(owner.getByText("No requests waiting")).toBeVisible();
  await checkScreen(owner);
  await emailAfter(from, /^Your barber is not available: (Dana|Theo) is free/);

  // The customer takes the offer.
  await customer.goto(managePath);
  await expect(heading(customer)).toHaveText("Your barber is not available");
  await checkScreen(customer);
  from = sent().length;
  await customer.getByRole("button", { name: /^Accept (Dana|Theo)$/ }).click();
  await expect(heading(customer)).toHaveText("Booking rescheduled");
  await checkScreen(customer);
  await emailAfter(from, /^Your booking has moved/);
  await customer.goto(managePath);
  await expect(heading(customer)).toHaveText("Your booking");
});

test("the owner adds time off and moves a booking nobody answered", async ({ page }) => {
  // A Thursday afternoon at least three days ahead: everyone works then.
  const when = new Date(Date.now() + 3 * 86_400_000);
  while (when.getUTCDay() !== 4) when.setUTCDate(when.getUTCDate() + 1);
  when.setUTCHours(19, 0, 0, 0);
  await bookElsewhere(BARBER_IDS.marco, when.toISOString());

  await signIn(page, E2E_OWNER_EMAIL, ownerPassword());
  await link(page, "Time off requests").click();
  await link(page, "Add time off for a barber").click();
  await expect(heading(page)).toHaveText("Add time off");
  await page.getByText("Marco", { exact: true }).click();
  await input(page, "From date").fill(typedDate(when));
  await input(page, "To date").fill(typedDate(when));
  await button(page, "Add time off").click();
  // The first try shows who is affected.
  await expect(page.getByRole("heading", { name: "1 booking needs a new barber" })).toBeVisible();
  await checkScreen(page);
  await button(page, "Add time off").click();
  await expect(heading(page)).toHaveText("Time off added");
  await checkScreen(page);

  const date = when.toISOString().slice(0, 10);
  await page.goto(`/staff/day?date=${date}&barber=${BARBER_IDS.marco}`);
  await expect(page.getByText("Needs a new barber")).toBeVisible();
  await checkScreen(page);
  await page.getByRole("link", { name: /^Move to (Dana|Theo)$/ }).click();
  await expect(heading(page)).toHaveText(/^Move to (Dana|Theo)\?$/);
  await checkScreen(page);
  await page.getByRole("button", { name: /^Move to (Dana|Theo)$/ }).click();
  await expect(page.getByText("Nothing is booked for Marco.")).toBeVisible();
  await checkScreen(page);
});
