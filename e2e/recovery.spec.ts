// What the customer sees when something goes wrong, and how they get back.
import {
  BARBER_IDS,
  HAIRCUT_ID,
  bookElsewhere,
  countAppointments,
  deactivateBarber,
  deactivateService,
  removeWorkingHours,
  restoreSeed,
  useUpBookingLimit,
} from "./support/db";
import {
  alertWithText,
  bookButton,
  fillDetails,
  findDayWithTimes,
  heading,
  pickTime,
  setTurnstileMode,
  stubTurnstile,
  tokensIssued,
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
    expect(await countAppointments()).toBe(0);
  } finally {
    await restoreSeed();
  }
});

/** Marks the page, and counts full page loads from now on. A reload would lose the form. */
async function watchForReloads(page: import("@playwright/test").Page) {
  const loads: string[] = [];
  page.on("request", (request) => {
    if (request.isNavigationRequest()) loads.push(request.url());
  });
  await page.evaluate(() => {
    (window as unknown as { __sameDocument: boolean }).__sameDocument = true;
  });
  return {
    loads,
    stillSameDocument: () =>
      page.evaluate(() => (window as unknown as { __sameDocument?: boolean }).__sameDocument === true),
  };
}

test("a barber who leaves mid-flow sends the customer back to the barbers", async ({ page }) => {
  await toDetails(page, { barber: "Marco" });
  await fillDetails(page);
  await deactivateBarber(BARBER_IDS.marco);
  const reloads = await watchForReloads(page);

  await bookButton(page).click();

  await expect(heading(page)).toHaveText("Choose a barber");
  await expect(page.getByText("That service or barber is no longer available")).toBeVisible();
  await expect(page.getByText("Pick again. Your details are saved.")).toBeVisible();
  await expect(page.getByRole("radio", { name: /Marco/ })).toHaveCount(0);
  expect(await countAppointments()).toBe(0);

  // The details really are saved: no page reload, and the form is still filled.
  await page.getByRole("radio", { name: /Any barber/ }).check({ force: true });
  await page.getByRole("button", { name: "Continue" }).click();
  await findDayWithTimes(page);
  await pickTime(page);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(heading(page)).toHaveText("Your details");
  await expect(page.getByLabel("Full name")).toHaveValue("Alex Rivera");
  expect(await reloads.stillSameDocument()).toBe(true);
  expect(reloads.loads).toEqual([]);
});

test("a service that is withdrawn mid-flow sends the customer back to the services", async ({ page }) => {
  await toDetails(page);
  await fillDetails(page);
  await deactivateService(HAIRCUT_ID);
  const reloads = await watchForReloads(page);

  await bookButton(page).click();

  await expect(heading(page)).toHaveText("Choose a service");
  await expect(page.getByText("That service or barber is no longer available")).toBeVisible();
  await expect(page.getByRole("radio", { name: /^Haircut 30 min/ })).toHaveCount(0);
  await expect(page.getByRole("radio", { name: /Beard trim/ })).toHaveCount(1);
  expect(await countAppointments()).toBe(0);
  expect(await reloads.stillSameDocument()).toBe(true);
  expect(reloads.loads).toEqual([]);
});

test("too many attempts: the customer is told to wait, and nothing is booked", async ({ page }) => {
  await toDetails(page);
  await fillDetails(page);
  await useUpBookingLimit();

  await bookButton(page).click();

  await expect(alertWithText(page, "Too many attempts")).toContainText(/Please wait about (a minute|\d+ minutes)/);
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

test("bot check: leaving the details step drops a pending booking", async ({ page }) => {
  await stubTurnstile(page, "silent");
  await toDetails(page);
  await fillDetails(page);
  await bookButton(page).click(); // waits for a token that never comes
  await expect(page.getByRole("button", { name: "Booking…" })).toBeDisabled();

  await page.getByRole("button", { name: "Back" }).click();
  await expect(heading(page)).toHaveText("Pick a day and time");
  await pickTime(page, 3); // a different time
  await setTurnstileMode(page, "pass");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(heading(page)).toHaveText("Your details");

  // The new widget hands over its token. The old wait must not use it.
  await expect.poll(() => tokensIssued(page)).toBeGreaterThan(0);
  await expect(page.getByRole("button", { name: "Book appointment" })).toBeEnabled();
  expect(await countAppointments()).toBe(0);
  await expect(page.getByLabel("Full name")).toHaveValue("Alex Rivera");

  await bookButton(page).click(); // only now
  await expect(page).toHaveURL(/\/book\/confirmed\//);
  expect(await countAppointments()).toBe(1);
});

// The booking is made but the answer never reaches the browser.
async function loseTheNextAnswer(page: import("@playwright/test").Page) {
  let lost = false;
  await page.route("**/book**", async (route) => {
    const request = route.request();
    if (lost || request.method() !== "POST" || !request.headers()["next-action"]) return route.continue();
    lost = true;
    await route.fetch(); // the server books
    await route.abort("connectionreset"); // the browser never hears
  });
}

test("a lost answer, then the same choices: the retry opens the booking that was made", async ({ page }) => {
  await stubTurnstile(page, "pass");
  await toDetails(page);
  await fillDetails(page);
  await loseTheNextAnswer(page);
  await bookButton(page).click();
  await expect(alertWithText(page, "Something went wrong on our side")).toBeVisible();
  expect(await countAppointments()).toBe(1);

  await expect.poll(() => tokensIssued(page)).toBeGreaterThan(1); // a fresh bot check
  await bookButton(page).click();
  await expect(page).toHaveURL(/\/book\/confirmed\//);
  expect(await countAppointments()).toBe(1); // not booked twice
});

test("a lost answer, then other details: the customer is told, not sent to the old booking", async ({ page }) => {
  await stubTurnstile(page, "pass");
  await toDetails(page);
  await fillDetails(page);
  await loseTheNextAnswer(page);
  await bookButton(page).click();
  // The booking was made, so the message must not say it was not.
  const failed = alertWithText(page, "Something went wrong on our side");
  await expect(failed).toBeVisible();
  await expect(failed).toContainText("We could not confirm your booking");
  await expect(failed).not.toContainText("was not made");
  expect(await countAppointments()).toBe(1);

  await page.getByLabel("Email").fill("someone.else@example.com"); // same time, same barber
  await expect.poll(() => tokensIssued(page)).toBeGreaterThan(1);
  await bookButton(page).click();

  await expect(alertWithText(page, "An earlier try of this booking went through")).toBeVisible();
  await expect(page).toHaveURL(/step=4/);
  expect(await countAppointments()).toBe(1); // still only the first booking
});

test("a lost answer, then other choices: the customer is told, and decides", async ({ page }) => {
  await stubTurnstile(page, "pass");
  await toDetails(page);
  await fillDetails(page);
  await loseTheNextAnswer(page);
  await bookButton(page).click();
  await expect(alertWithText(page, "Something went wrong on our side")).toBeVisible();
  expect(await countAppointments()).toBe(1);

  await page.getByRole("button", { name: "Back" }).click();
  await pickTime(page, 4);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(heading(page)).toHaveText("Your details");
  await expect.poll(() => tokensIssued(page)).toBeGreaterThan(1);
  await bookButton(page).click();

  const alert = alertWithText(page, "An earlier try of this booking went through");
  await expect(alert).toBeVisible();
  await expect(page).toHaveURL(/step=4/); // not sent to the old booking
  await expect(alert.getByRole("link", { name: "Open that booking" })).toHaveAttribute(
    "href",
    /^\/book\/confirmed\//,
  );
  expect(await countAppointments()).toBe(1);

  await alert.getByRole("button", { name: "Book the new time as well" }).click();
  await expect(alert).toBeHidden();
  await expect.poll(() => tokensIssued(page)).toBeGreaterThan(2);
  await bookButton(page).click();
  await expect(page).toHaveURL(/\/book\/confirmed\//);
  expect(await countAppointments()).toBe(2);
});
