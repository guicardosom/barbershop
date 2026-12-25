// The Playwright `test` with two fixes for every test:
//  - the database is reset before each test, and
//  - Next's dev-only "N" indicator is hidden, because it can sit over buttons
//    at 360 px (it does not exist in a production build), and
//  - transitions are off, so axe never measures a colour halfway through a change.
import { test as base, expect, type BrowserContext } from "@playwright/test";
import { resetState } from "./db";

/** Also for any browser a test opens itself: without it, axe can catch a fading button. */
export async function calmPages(context: BrowserContext) {
  await context.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent =
        "nextjs-portal{display:none!important}" +
        "*,*::before,*::after{transition:none!important;animation:none!important}";
      document.head.append(style);
    });
  });
}

export const test = base.extend<{ reset: void }>({
  reset: [
    async ({ context }, use) => {
      await resetState();
      await calmPages(context);
      await use();
    },
    { auto: true },
  ],
});

export { expect };
