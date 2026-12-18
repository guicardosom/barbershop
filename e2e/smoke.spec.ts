import { expect, test } from "@playwright/test";

// Deliberately does not touch the database, so it passes in CI
// with a placeholder DATABASE_URL.
test("home page loads and says the app is running", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: "Barbershop booking" }),
  ).toBeVisible();
  await expect(page.getByText("The app is running.")).toBeVisible();
});
