// What the customer sees when something goes wrong, and how they get back.
import {
  BARBER_IDS,
  bookElsewhere,
  countAppointments,
  deactivateBarber,
  removeWorkingHours,
  restoreSeed,
  useUpBookingLimit,
} from "./support/db";
import {
  alertWithText,
  bookButton,
  fillDetails,
  heading,
  setTurnstileMode,
  stubTurnstile,
  toDetails,
} from "./support/flow";
import { expect, test } from "./support/test";

test.beforeEach(async ({ page }) => {
  await stubTurnstile(page, "pass");
});

test("slot just taken, named barber: back to the times with the details kept", async ({ page }) => {
  const time = await toDetails(page, { barber: "Marco" });
  await fillDetails(page);
  await bookElsewhere(BARBER_IDS.marco, time.startsAt);

  await bookButton(page).click();

  await expect(heading(page)).toHaveText("Pick a day and time");
  const notice = page.getByText("That time was just taken").locator("..").locator("..");
  await expect(notice).toContainText("Marco is no longer free at");
  await expect(notice).toContainText("Your details are saved, and the bot check runs again when you book.");
  expect(await countAppointments()).toBe(1); // only the one from someone else

  // The taken time is gone from the fresh list, and the customer picks another.
  await expect(page.locator(`input[name=time][value="${time.startsAt}"]`)).toHaveCount(0);
  await page.locator("input[name=time]").first().locator("..").click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByLabel("Full name")).toHaveValue("Alex Rivera");
  await expect(page.getByLabel("Email")).toHaveValue("alex.rivera@example.com");
  await bookButton(page).click();
  await expect(page).toHaveURL(/\/book\/confirmed\//);
  expect(await countAppointments()).toBe(2);
});

test("slot just taken, any barber: the message names no barber", async ({ page }) => {
  const time = await toDetails(page, { barber: "Any barber" });
  await fillDetails(page);
  for (const id of Object.values(BARBER_IDS)) await bookElsewhere(id, time.startsAt);

  await bookButton(page).click();

  await expect(heading(page)).toHaveText("Pick a day and time");
  const notice = page.getByText("That time was just taken").locator("..").locator("..");
  await expect(notice).toContainText("No barber is free at");
  for (const name of ["Marco", "Dana", "Theo"]) await expect(notice).not.toContainText(name);
});

test("a time that is no longer offered sends the customer back to the times", async ({ page }) => {
  const time = await toDetails(page, { barber: "Marco" });
  await fillDetails(page);
  await removeWorkingHours(BARBER_IDS.marco);
  try {
    await bookButton(page).click();
    await expect(heading(page)).toHaveText("Pick a day and time");
    await expect(page.getByText("That time is no longer offered")).toBeVisible();
    await expect(page.getByText("Your details are saved.")).toBeVisible();
    await expect(page.locator(`input[name=time][value="${time.startsAt}"]`)).toHaveCount(0);
  } finally {
    restoreSeed();
  }
  expect(await countAppointments()).toBe(0);
});

test("a barber who leaves mid-flow sends the customer back to the barbers", async ({ page }) => {
  await toDetails(page, { barber: "Marco" });
  await fillDetails(page);
  await deactivateBarber(BARBER_IDS.marco);

  await bookButton(page).click();

  await expect(heading(page)).toHaveText("Choose a barber");
  await expect(page.getByText("That service or barber is no longer available")).toBeVisible();
  await expect(page.getByText("Pick again. Your details are saved.")).toBeVisible();
  await expect(page.getByRole("radio", { name: /Marco/ })).toHaveCount(0);
  expect(await countAppointments()).toBe(0);
});

test("too many attempts: the customer is told to wait, and nothing is booked", async ({ page }) => {
  await toDetails(page);
  await fillDetails(page);
  await useUpBookingLimit();

  await bookButton(page).click();

  await expect(alertWithText(page, "Too many attempts")).toBeVisible();
  await expect(alertWithText(page, "Please wait a minute")).toBeVisible();
  expect(await countAppointments()).toBe(0);
});

test("the form shows what to fix, with links to the fields", async ({ page }) => {
  await toDetails(page);
  await bookButton(page).click();

  const summary = alertWithText(page, "Fix 2 things to continue");
  await expect(summary).toBeVisible();
  await expect(page.getByText("Enter your name").first()).toBeVisible();
  await expect(page.getByLabel("Full name")).toHaveAttribute("aria-invalid", "true");
  await summary.getByRole("link", { name: "Enter an email like name@example.com" }).click();
  await expect(page.getByLabel("Email")).toBeFocused();
  expect(await countAppointments()).toBe(0);

  await page.getByLabel("Full name").fill("Alex Rivera");
  await expect(page.getByLabel("Full name")).not.toHaveAttribute("aria-invalid", "true");
});

test("bot check: a failed widget shows the alert, and trying again works", async ({ page }) => {
  await stubTurnstile(page, "fail");
  await toDetails(page);
  await fillDetails(page);
  await expect(alertWithText(page, "The bot check did not work")).toBeVisible();

  await setTurnstileMode(page, "pass");
  await page.getByRole("button", { name: "Try the bot check again" }).click();
  await expect(alertWithText(page, "The bot check did not work")).toBeHidden();
  await bookButton(page).click();
  await expect(page).toHaveURL(/\/book\/confirmed\//);
});

test("bot check: an expired token shows the alert", async ({ page }) => {
  await stubTurnstile(page, "expired");
  await toDetails(page);
  await expect(alertWithText(page, "The bot check did not work")).toBeVisible();
});

test("bot check: a script that cannot load shows the alert", async ({ page }) => {
  await stubTurnstile(page, "blocked");
  await toDetails(page);
  await expect(alertWithText(page, "The bot check did not work")).toBeVisible();
});

test("bot check: a visible challenge opens the slot and is announced", async ({ page }) => {
  await stubTurnstile(page, "challenge");
  await toDetails(page);
  await expect(page.getByRole("status").filter({ hasText: "Please complete the bot check below." })).toBeVisible();
});

test("bot check: pressing Book with no token waits, then gives up after 15 seconds", async ({ page }) => {
  await stubTurnstile(page, "silent");
  await page.clock.install();
  await toDetails(page);
  await fillDetails(page);
  await bookButton(page).click();
  await expect(page.getByRole("button", { name: "Booking…" })).toBeDisabled();
  await expect(alertWithText(page, "The bot check did not work")).toBeHidden();

  await page.clock.fastForward(16_000);

  await expect(alertWithText(page, "The bot check did not work")).toBeVisible();
  await expect(page.getByRole("button", { name: "Book appointment" })).toBeEnabled();
  expect(await countAppointments()).toBe(0);
});

test("bot check: pressing Book before the token arrives books as soon as it does", async ({ page }) => {
  await stubTurnstile(page, "pass");
  await toDetails(page);
  await fillDetails(page);
  await bookButton(page).click();
  await expect(page).toHaveURL(/\/book\/confirmed\//);
});
