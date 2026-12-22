// The desktop layout: the same single column in a centred 640 px card.
import AxeBuilder from "@axe-core/playwright";
import { bookButton, fillDetails, heading, noHorizontalScroll, stubTurnstile, toDetails } from "./support/flow";
import { expect, test } from "./support/test";

const cardWidth = (page: import("@playwright/test").Page) =>
  page.locator("main > div").first().evaluate((el) => Math.round(el.getBoundingClientRect().width));

for (const width of [1280, 768]) {
  test(`the booking flow sits in a 640 px card at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await stubTurnstile(page, "pass");

    await page.goto("/book");
    expect(await cardWidth(page)).toBe(640);
    await noHorizontalScroll(page);

    await toDetails(page);
    expect(await cardWidth(page)).toBe(640);
    await noHorizontalScroll(page);
    await expect(page.getByText("Step 4 of 4 · Your details")).toBeVisible();

    await fillDetails(page);
    await bookButton(page).click();
    await expect(heading(page)).toHaveText("You're booked");
    expect(await cardWidth(page)).toBe(640);
    await noHorizontalScroll(page);
  });
}

test("the home page has two columns", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("status")).toBeVisible();
  await noHorizontalScroll(page);

  const button = (await page.getByRole("link", { name: "Book an appointment" }).boundingBox())!;
  const card = (await page.getByRole("region", { name: "Visit us" }).boundingBox())!;
  expect(card.x).toBeGreaterThan(button.x + button.width);

  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .exclude("nextjs-portal")
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});

test("the time tiles are a three-column grid with the price in the summary bar", async ({ page }) => {
  await stubTurnstile(page, "pass");
  await toDetails(page); // ends on step 4; go back to the times
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByText("Haircut · Any barber · $35")).toBeVisible();
  const columns = await page
    .locator("input[name=time]")
    .first()
    .evaluate((input) => getComputedStyle(input.closest("div")!).gridTemplateColumns.split(" ").length);
  expect(columns).toBe(3);

  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .exclude("nextjs-portal")
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});
