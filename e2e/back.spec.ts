import { chooseBarber, chooseService, findDayWithTimes, heading, pickTime, stubTurnstile } from "./support/flow";
import { expect, test } from "./support/test";

test.beforeEach(async ({ page }) => {
  await stubTurnstile(page, "pass");
});

test("the browser's Back and Forward move one step and keep the choices", async ({ page }) => {
  await chooseService(page, "Beard trim");
  await chooseBarber(page, "Marco");
  await findDayWithTimes(page);
  await pickTime(page);
  await expect(page).toHaveURL(/step=3/);

  await page.goBack();
  await expect(page).toHaveURL(/step=2/);
  await expect(heading(page)).toHaveText("Choose a barber");
  await expect(page.getByRole("radio", { name: /Marco/ })).toBeChecked();

  await page.goBack();
  await expect(heading(page)).toHaveText("Choose a service");
  await expect(page).not.toHaveURL(/step=/);
  await expect(page.getByRole("radio", { name: /Beard trim/ })).toBeChecked();

  await page.goForward();
  await expect(heading(page)).toHaveText("Choose a barber");
  await page.goForward();
  await expect(heading(page)).toHaveText("Pick a day and time");
});

test("the Back button goes one step, and moves focus to the new heading", async ({ page }) => {
  await chooseService(page);
  await chooseBarber(page);
  await page.getByRole("button", { name: "Back" }).click();
  await expect(heading(page)).toHaveText("Choose a barber");
  await expect(heading(page)).toBeFocused();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(heading(page)).toHaveText("Choose a service");
  await expect(heading(page)).toBeFocused();
});

test("the details stay when the customer goes back and returns", async ({ page }) => {
  await chooseService(page);
  await chooseBarber(page);
  await findDayWithTimes(page);
  await pickTime(page);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Full name").fill("Alex Rivera");
  await page.getByLabel("Email").fill("alex.rivera@example.com");

  await page.goBack();
  await expect(heading(page)).toHaveText("Pick a day and time");
  await page.goForward();
  await expect(page.getByLabel("Full name")).toHaveValue("Alex Rivera");
  await expect(page.getByLabel("Email")).toHaveValue("alex.rivera@example.com");
});

test("a link to a step that cannot be reached shows the nearest one", async ({ page }) => {
  await page.goto("/book?step=4");
  await expect(heading(page)).toHaveText("Pick a day and time");
  await expect(page).toHaveURL(/step=3/);
});
