import { countAppointments } from "./support/db";
import {
  bookButton,
  chooseBarber,
  chooseService,
  fillDetails,
  findDayWithTimes,
  heading,
  noHorizontalScroll,
  pickTime,
  stubTurnstile,
} from "./support/flow";
import { expect, test } from "./support/test";

test("a guest books a haircut from a phone, with no sideways scrolling", async ({ page }) => {
  const cloudflareRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("challenges.cloudflare.com")) cloudflareRequests.push(request.url());
  });
  await stubTurnstile(page, "pass");

  await chooseService(page);
  await expect(page.getByText("Step 2 of 4 · Barber")).toBeVisible();
  await noHorizontalScroll(page);

  await chooseBarber(page); // Any barber is the default
  await expect(page.getByText("Step 3 of 4 · Date and time")).toBeVisible();
  await noHorizontalScroll(page);

  await findDayWithTimes(page);
  const time = await pickTime(page);
  await noHorizontalScroll(page);
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(heading(page)).toHaveText("Your details");
  await expect(page.getByText("Step 4 of 4 · Your details")).toBeVisible();
  await noHorizontalScroll(page);
  await fillDetails(page);
  await bookButton(page).click();

  await expect(page).toHaveURL(/\/book\/confirmed\//);
  await expect(heading(page)).toHaveText("You're booked");
  await expect(page.getByText(`${time.start} –`)).toBeVisible();
  await expect(page.getByText("Alex Rivera")).toBeVisible();
  await noHorizontalScroll(page);
  expect(await countAppointments()).toBe(1);

  // The private page loads no Cloudflare script, even right after the form did.
  const before = cloudflareRequests.length;
  await page.reload();
  await expect(heading(page)).toHaveText("You're booked");
  expect(cloudflareRequests.length).toBe(before);
  expect(await page.locator("script[data-turnstile-api]").count()).toBe(0);
});

test("the bot check token is checked by the server: a second booking needs a new one", async ({ page }) => {
  await stubTurnstile(page, "pass");
  await chooseService(page);
  await chooseBarber(page);
  await findDayWithTimes(page);
  await pickTime(page, 1);
  await page.getByRole("button", { name: "Continue" }).click();
  await fillDetails(page);
  await bookButton(page).click();
  await expect(page).toHaveURL(/\/book\/confirmed\//);

  await page.getByRole("link", { name: "Book another appointment" }).click();
  await expect(heading(page)).toHaveText("Choose a service");
  expect(await countAppointments()).toBe(1);
});
