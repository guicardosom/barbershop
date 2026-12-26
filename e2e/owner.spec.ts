// The owner's services, barbers, hours and customer erasing (F10), at phone and
// desktop width.
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { BARBER_IDS, bookElsewhere, comingThursday, pastVisit, restoreSeed } from "./support/db";
import { E2E_OWNER_EMAIL } from "./support/env";
import {
  bookButton,
  chooseBarber,
  chooseService,
  fillDetails,
  heading,
  stubTurnstile,
  toDetails,
} from "./support/flow";
import { button, checkScreen, input, link, signIn } from "./support/staff";
import { expect, test } from "./support/test";

// These tests change the shop itself, which the reset between tests leaves alone.
test.beforeEach(restoreSeed);
test.afterAll(restoreSeed);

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

async function asOwner(page: Page) {
  await signIn(page, E2E_OWNER_EMAIL, process.env.E2E_OWNER_PASSWORD!);
}

test("services: add, edit, deactivate and reactivate, then a barber offers it", async ({ page }) => {
  test.setTimeout(120_000);
  await asOwner(page);
  await link(page, "Services").click();
  await expect(heading(page)).toHaveText("Services");
  await checkScreen(page);

  await link(page, "Add service").click();
  await button(page, "Add service").click();
  await expect(page.getByText("Enter a name.")).toBeVisible();
  await checkScreen(page);
  await input(page, "Name").fill("haircut");
  await input(page, "Length in minutes").fill("10");
  await input(page, "Price in dollars").fill("12.50");
  await button(page, "Add service").click();
  await expect(page.getByText("That name is already used. Pick another.")).toBeVisible();
  await input(page, "Name").fill("Eyebrow trim");
  await button(page, "Add service").click();
  await expect(heading(page)).toHaveText("Service added");
  await checkScreen(page);
  await link(page, "Back to services").click();

  await link(page, "Edit Eyebrow trim").click();
  await expect(input(page, "Price in dollars")).toHaveValue("12.50");
  await input(page, "Price in dollars").fill("15");
  await checkScreen(page);
  await button(page, "Save changes").click();
  await expect(page.getByText("Eyebrow trim is now 10 min · $15.")).toBeVisible();
  await checkScreen(page);
  await link(page, "Back to services").click();

  await link(page, "Deactivate Eyebrow trim").click();
  await expect(page.getByText("No upcoming bookings")).toBeVisible();
  await checkScreen(page);
  await button(page, "Deactivate").click();
  await expect(heading(page)).toHaveText("Service deactivated");
  await link(page, "Back to services").click();
  await link(page, "Reactivate Eyebrow trim").click();
  await checkScreen(page);
  await button(page, "Reactivate").click();
  await expect(heading(page)).toHaveText("Service reactivated");

  await page.goto(`/staff/barbers/${BARBER_IDS.marco}/services`);
  await page.getByRole("checkbox", { name: /^Eyebrow trim/ }).check();
  await checkScreen(page);
  await button(page, "Save services").click();
  await expect(heading(page)).toHaveText("Saved");

  await chooseService(page, "Eyebrow trim");
  await chooseBarber(page, "Marco");
});

test("shorter hours email the customer, who takes the offered barber", async ({ page }) => {
  test.setTimeout(120_000);
  // Booked through the screens, so the booking has its private link.
  await stubTurnstile(page, "pass");
  const { startsAt } = await toDetails(page, { barber: "Marco", timeIndex: 5 });
  await fillDetails(page);
  await bookButton(page).click();
  await expect(heading(page)).toHaveText("You're booked");
  const weekday = new Date(startsAt).toLocaleDateString("en-US", {
    timeZone: "America/Toronto",
    weekday: "long",
  });
  await asOwner(page);
  await link(page, "Barbers").click();
  await checkScreen(page);
  await link(page, "Manage Marco").click();
  await expect(heading(page)).toHaveText("Marco");
  await checkScreen(page);
  await link(page, "Change hours").click();
  await checkScreen(page);

  const day = page.getByRole("group", { name: weekday, exact: true });
  await day.getByLabel("Morning start").fill("nine");
  await button(page, "Save hours").click();
  await expect(page.getByText("Fix 1 day")).toBeVisible();
  await checkScreen(page);
  // A day off, so the booking cannot stay.
  for (const box of ["Morning start", "Morning end", "Afternoon start", "Afternoon end"]) {
    await day.getByLabel(box).fill("");
  }
  await button(page, "Save hours").click();

  await expect(heading(page)).toHaveText("Change Marco's hours?");
  await expect(page.getByRole("heading", { name: "1 booking needs a new barber" })).toBeVisible();
  await checkScreen(page);
  // Going back keeps what was typed.
  await button(page, "Go back").click();
  await expect(day.getByLabel("Afternoon end")).toHaveValue("");
  await button(page, "Save hours").click();

  const from = sent().length;
  await button(page, "Save and email them").click();
  await expect(heading(page)).toHaveText("Saved");
  await expect(page.getByText("1 customer was emailed.")).toBeVisible();
  await checkScreen(page);

  const subject = /^Your barber is not available: (Dana|Theo) is free/;
  await expect.poll(() => sent().slice(from).some((e) => subject.test(e.subject))).toBe(true);
  const email = sent().slice(from).find((e) => subject.test(e.subject))!;
  await page.goto(new URL(/https?:\S+\/book\/manage\/\S+/.exec(email.text)![0]).pathname);
  await page.getByRole("button", { name: /^Accept (Dana|Theo)$/ }).click();
  await expect(heading(page)).toHaveText("Booking rescheduled");
});

test("barbers: add, rename, deactivate with a booking, reactivate", async ({ page }) => {
  test.setTimeout(120_000);
  await bookElsewhere(BARBER_IDS.dana, comingThursday().toISOString());
  await asOwner(page);
  await page.goto("/staff/barbers/new");
  await checkScreen(page);
  await input(page, "Name").fill("Ravi");
  await button(page, "Add barber").click();
  await expect(heading(page)).toHaveText("Barber added");
  await checkScreen(page);

  await page.goto(`/staff/barbers/${BARBER_IDS.dana}/rename`);
  await checkScreen(page);
  await input(page, "Name").fill("Ravi");
  await button(page, "Save name").click();
  await expect(page.getByText("That name is already used. Pick another.")).toBeVisible();
  await input(page, "Name").fill("Dana K.");
  await button(page, "Save name").click();
  await expect(heading(page)).toHaveText("Name saved");

  await link(page, "Back to Dana K.").click();
  await link(page, "Deactivate").click();
  await expect(page.getByRole("heading", { name: "1 booking needs a new barber" })).toBeVisible();
  await checkScreen(page);
  await button(page, "Save and email them").click();
  await expect(page.getByText("Dana K. is now inactive. 1 customer was emailed.")).toBeVisible();
  await checkScreen(page);

  await page.goto(`/staff/barbers/${BARBER_IDS.dana}/status`);
  await checkScreen(page);
  await button(page, "Reactivate").click();
  await expect(heading(page)).toHaveText("Barber reactivated");
});

test("a customer's details are erased, but not while a visit is coming", async ({ page }) => {
  await pastVisit("Priya Shah", "priya.shah@example.com");
  await bookElsewhere(BARBER_IDS.marco, comingThursday().toISOString());
  await asOwner(page);
  await link(page, "Customers").click();
  await checkScreen(page);

  const search = async (email: string) => {
    await input(page, "Customer's email").fill(email);
    await button(page, "Search").click();
  };
  await search("priya.shah@");
  await expect(page.getByText("Enter an email like name@example.com.")).toBeVisible();
  await checkScreen(page);

  await search("else@example.com");
  await expect(page.getByText("Can't erase yet")).toBeVisible();
  await expect(button(page, "Erase details")).toHaveCount(0);
  await checkScreen(page);
  await button(page, "Search again").click();

  await search("Priya.Shah@example.com");
  await expect(heading(page)).toHaveText("Customer found");
  // The email never goes into the address.
  await expect(page).toHaveURL(/\/staff\/customers$/);
  await checkScreen(page);
  await button(page, "Erase details").click();
  await checkScreen(page);
  await button(page, "Yes, erase details").click();
  await expect(heading(page)).toHaveText("Details erased");
  await checkScreen(page);
  await button(page, "Search another customer").click();
  await search("priya.shah@example.com");
  await expect(page.getByText("No customer found")).toBeVisible();
  await checkScreen(page);
});
