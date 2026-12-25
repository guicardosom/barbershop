// What the staff specs share.
import AxeBuilder from "@axe-core/playwright";
import type { Browser, Page } from "@playwright/test";
import { heading, noHorizontalScroll } from "./flow";
import { calmPages, expect } from "./test";

export const GENERATED = /^([A-Za-z0-9]{4}-){3}[A-Za-z0-9]{4}$/;

/** The same checks as a11y.spec.ts, at phone and desktop width. */
export async function checkScreen(page: Page) {
  // A server action that renews the session re-renders the page, and the title
  // is missing for a moment. A page with none at all still fails here.
  await expect(page).toHaveTitle(/\S/);
  const size = page.viewportSize()!;
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: size.height });
    await noHorizontalScroll(page);
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .exclude("nextjs-portal")
      .analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(" ")}`), `axe at ${width}`).toEqual([]);
  }
}

export const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
export const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });
export const input = (page: Page, label: string) => page.getByLabel(label, { exact: true });

export async function submitSignIn(page: Page, email: string, password: string) {
  await input(page, "Email").fill(email);
  await input(page, "Password").fill(password);
  await button(page, "Sign in").click();
}

export async function signIn(page: Page, email: string, password: string) {
  await page.goto("/staff/sign-in");
  await submitSignIn(page, email, password);
  await expect(heading(page)).toHaveText("Staff home");
}

/** A second person, in their own browser. */
export async function otherBrowser(browser: Browser) {
  const context = await browser.newContext();
  await calmPages(context);
  return context.newPage();
}

export async function shownPassword(page: Page) {
  const text = page.getByText(GENERATED);
  await expect(text).toBeVisible();
  return (await text.textContent())!;
}
