import type { Page } from "@playwright/test";
import { expect } from "./test";
import { TURNSTILE_DUMMY_TOKEN } from "./env";

export type TurnstileMode =
  /** Gives a token straight away. */
  | "pass"
  /** Calls the error callback. */
  | "fail"
  /** Gives a token, then says it expired. */
  | "expired"
  /** Says a challenge is showing, and gives no token. */
  | "challenge"
  /** Does nothing: no token ever arrives. */
  | "silent"
  /** The script cannot be loaded at all. */
  | "blocked";

/**
 * Replaces Cloudflare's script with a small stand-in, with a Playwright route.
 * The app has no switch for this: it loads the same script URL it always does.
 * Change `mode` later with setTurnstileMode, before the details step renders.
 */
export async function stubTurnstile(page: Page, mode: TurnstileMode = "pass") {
  await page.addInitScript((m) => {
    (window as unknown as { __tsMode: string }).__tsMode = m;
  }, mode);
  await page.route("https://challenges.cloudflare.com/**", (route) => {
    if ((route.request().url().includes("api.js")) && mode === "blocked") return route.abort();
    return route.fulfill({
      contentType: "text/javascript",
      body: `
        (function () {
          var n = 0;
          window.turnstile = {
            remove: function () {},
            reset: function () {},
            render: function (el, o) {
              var mode = window.__tsMode || "pass";
              var id = "stub" + ++n;
              setTimeout(function () {
                if (mode === "pass") {
                  window.__tsTokens = (window.__tsTokens || 0) + 1; // tests wait for this
                  o.callback(${JSON.stringify(TURNSTILE_DUMMY_TOKEN)});
                }
                else if (mode === "fail") o["error-callback"]();
                else if (mode === "expired") {
                  o.callback(${JSON.stringify(TURNSTILE_DUMMY_TOKEN)});
                  setTimeout(function () { o["expired-callback"](); }, 100);
                } else if (mode === "challenge") {
                  o["before-interactive-callback"]();
                  el.style.height = "65px";
                }
              }, 50);
              return id;
            }
          };
        })();`,
    });
  });
}

export async function setTurnstileMode(page: Page, mode: Exclude<TurnstileMode, "blocked">) {
  await page.evaluate((m) => {
    (window as unknown as { __tsMode: string }).__tsMode = m;
  }, mode);
}

/** How many tokens the stub has handed out so far (in "pass" mode). */
export const tokensIssued = (page: Page) =>
  page.evaluate(() => (window as unknown as { __tsTokens?: number }).__tsTokens ?? 0);

export async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, "page scrolls sideways").toBeLessThanOrEqual(0);
}

export const heading = (page: Page) => page.getByRole("heading", { level: 1 });

export async function chooseService(page: Page, name = "Haircut") {
  await page.goto("/book");
  await expect(heading(page)).toHaveText("Choose a service");
  // "Haircut 30 min $35": the name, then the duration. Not "Haircut and beard trim".
  await page.getByRole("radio", { name: new RegExp(`^${name} \\d`) }).check({ force: true });
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(heading(page)).toHaveText("Choose a barber");
}

export async function chooseBarber(page: Page, name = "Any barber") {
  await page.getByRole("radio", { name: new RegExp(`^${name}( |$)`) }).check({ force: true });
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(heading(page)).toHaveText("Pick a day and time");
}

/**
 * Moves to the first day with at least `minTimes` free times, so the choice of
 * day does not depend on the hour the suite runs. Late in the afternoon today
 * may have one time left, and a booking elsewhere can take up to three times
 * from a list (the 15-minute starts that overlap it). Six leaves some on every
 * ordinary day, so the tests can pick one, book it elsewhere and pick another.
 */
export async function findDayWithTimes(page: Page, minTimes = 6) {
  const times = page.locator("input[name=time]");
  const strip = page.getByRole("group", { name: /^Days,/ });
  const days = strip.getByRole("button");
  for (let i = 0; i < 14; i++) {
    await expect(page.getByText("Loading times…")).toBeHidden();
    if ((await times.count()) >= minTimes) return;

    // Go to the next day with the week strip. The "Next day" button exists only
    // on a day with no times at all, so it cannot be used for a day with a few.
    const labels = await days.evaluateAll((buttons) =>
      buttons.map((button) => button.getAttribute("aria-pressed")),
    );
    const pressed = labels.indexOf("true");
    if (pressed >= 0 && pressed < labels.length - 1) {
      await days.nth(pressed + 1).click();
    } else {
      const week = await strip.getAttribute("aria-label");
      await page.getByRole("button", { name: "Next week" }).click();
      await expect(strip).not.toHaveAttribute("aria-label", week!);
      await days.first().click();
    }
  }
  throw new Error("No day with enough times in the next 14 days");
}

/** Picks the time at `index` and returns its start label and ISO instant. */
export async function pickTime(page: Page, index = 0) {
  const radio = page.locator("input[name=time]").nth(index);
  const startsAt = await radio.getAttribute("value");
  const label = radio.locator("xpath=..");
  const start = (await label.locator("span.text-lg").first().innerText()).trim();
  await label.click();
  await expect(radio).toBeChecked();
  return { start, startsAt: startsAt! };
}

export async function toDetails(page: Page, options: { barber?: string; timeIndex?: number } = {}) {
  await chooseService(page);
  await chooseBarber(page, options.barber);
  await findDayWithTimes(page);
  const time = await pickTime(page, options.timeIndex ?? 0);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(heading(page)).toHaveText("Your details");
  return time;
}

export async function fillDetails(page: Page) {
  await page.getByLabel("Full name").fill("Alex Rivera");
  await page.getByLabel("Email").fill("alex.rivera@example.com");
  await page.getByLabel("Phone").fill("(416) 555-0148");
}

export const bookButton = (page: Page) => page.getByRole("button", { name: /Book appointment|Booking/ });

/** An alert with text. Next's route announcer is also an empty role=alert. */
export const alertWithText = (page: Page, text: string | RegExp) =>
  page.getByRole("alert").filter({ hasText: text });
