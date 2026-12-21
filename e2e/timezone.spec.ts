// Runs only in the "other-timezone" project: the browser's zone is Pacific/Auckland,
// 18 hours ahead of the shop. Today and the times must still be the shop's.
import { chooseBarber, chooseService, findDayWithTimes, heading, stubTurnstile } from "./support/flow";
import { expect, test } from "./support/test";

test("dates and times are in shop time (Toronto), not the browser's zone", async ({ page }) => {
  const browserZone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  expect(browserZone).toBe("Pacific/Auckland");

  await stubTurnstile(page, "pass");
  await chooseService(page);
  await chooseBarber(page);

  const torontoToday = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Toronto",
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date());
  // The first day shown is today in Toronto.
  await expect(page.getByRole("heading", { level: 2, name: torontoToday })).toBeVisible();
  await expect(page.getByRole("button", { name: torontoToday })).toHaveAttribute("aria-pressed", "true");

  await findDayWithTimes(page);
  await expect(page.getByText("Times shown in Toronto time.")).toBeVisible();
  const labels = await page.locator("input[name=time]").evaluateAll((inputs) =>
    inputs.map((input) => input.closest("label")!.querySelector("span.text-lg")!.textContent!.trim()),
  );
  expect(labels.length).toBeGreaterThan(0);
  for (const label of labels) {
    const [, hour, period] = /^(\d+):\d\d (a\.m\.|p\.m\.)$/.exec(label)!;
    const h = Number(hour);
    // The shop is open 9 a.m. to 6 p.m. in Toronto. In Auckland these would be other hours.
    const inside = period === "a.m." ? h >= 9 && h <= 11 : h === 12 || (h >= 1 && h <= 6);
    expect(inside, `${label} is outside the shop's hours`).toBe(true);
  }
  await expect(heading(page)).toHaveText("Pick a day and time");
});
