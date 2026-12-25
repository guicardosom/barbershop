// Staff sign-in and the owner's account screens, against the production build
// and the app's limited database login.
import AxeBuilder from "@axe-core/playwright";
import type { Browser, Page } from "@playwright/test";
import { BARBER_IDS, bookElsewhere } from "./support/db";
import { E2E_OWNER_EMAIL } from "./support/env";
import { alertWithText, chooseService, heading, noHorizontalScroll } from "./support/flow";
import { calmPages, expect, test } from "./support/test";

const GENERATED = /^([A-Za-z0-9]{4}-){3}[A-Za-z0-9]{4}$/;
const BARBER_EMAIL = "theo@example.com";
const ownerPassword = () => process.env.E2E_OWNER_PASSWORD!;

/** The same checks as a11y.spec.ts, at phone and desktop width. */
async function checkScreen(page: Page) {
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

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });
const input = (page: Page, label: string) => page.getByLabel(label, { exact: true });

async function submitSignIn(page: Page, email: string, password: string) {
  await input(page, "Email").fill(email);
  await input(page, "Password").fill(password);
  await button(page, "Sign in").click();
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/staff/sign-in");
  await submitSignIn(page, email, password);
  await expect(heading(page)).toHaveText("Staff home");
}

/** A second person, in their own browser. */
async function otherBrowser(browser: Browser) {
  const context = await browser.newContext();
  await calmPages(context);
  return context.newPage();
}

async function shownPassword(page: Page) {
  const text = page.getByText(GENERATED);
  await expect(text).toBeVisible();
  return (await text.textContent())!;
}

async function createTheo(owner: Page) {
  await owner.goto("/staff/accounts");
  await link(owner, "Create account for Theo").click();
  await input(owner, "Email").fill(BARBER_EMAIL);
  await button(owner, "Create account").click();
  await expect(heading(owner)).toHaveText("Account created");
  return shownPassword(owner);
}

test("signed out, every staff page leads to sign-in and there is no sign-up", async ({ page }) => {
  for (const path of ["/staff", "/staff/accounts", "/staff/password"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/staff\/sign-in$/);
  }
  const response = await page.goto("/staff/sign-in");
  expect(response!.headers()["cache-control"]).toContain("no-store");
  expect(response!.headers()["x-robots-tag"]).toContain("noindex");

  const signUp = await page.request.post("/api/auth/sign-up/email", {
    data: { email: "new@example.com", password: "a-long-password", name: "New" },
  });
  expect(signUp.status()).toBe(404);
});

test("sign-in errors, up to too many attempts", async ({ page }) => {
  await page.goto("/staff/sign-in");
  await checkScreen(page);
  await button(page, "Sign in").click();
  await expect(page.getByText("Enter your email address.")).toBeVisible();
  await expect(page.getByText("Enter your password.")).toBeVisible();
  await checkScreen(page);

  // The empty try above does not count: ten real ones are allowed.
  for (let attempt = 0; attempt < 10; attempt++) {
    await submitSignIn(page, E2E_OWNER_EMAIL, "not-the-password");
    await expect(alertWithText(page, "Wrong email or password")).toBeVisible();
  }
  await checkScreen(page);
  await submitSignIn(page, E2E_OWNER_EMAIL, ownerPassword());
  await expect(alertWithText(page, "Too many attempts")).toBeVisible();
  await checkScreen(page);
});

test("a barber account: create, change password, reset, delete", async ({ page: owner, browser }) => {
  // Far enough ahead to stay upcoming.
  const inThreeDays = new Date(Date.now() + 3 * 86_400_000);
  inThreeDays.setUTCHours(17, 0, 0, 0);
  await bookElsewhere(BARBER_IDS.theo, inThreeDays.toISOString());

  await signIn(owner, E2E_OWNER_EMAIL, ownerPassword());
  await checkScreen(owner);
  await link(owner, "Staff accounts").click();
  await expect(heading(owner)).toHaveText("Staff accounts");
  await checkScreen(owner);

  await link(owner, "Create account for Theo").click();
  await expect(heading(owner)).toHaveText("Create account");
  await input(owner, "Email").fill(E2E_OWNER_EMAIL);
  await button(owner, "Create account").click();
  await expect(owner.getByText("This email is already used by another account.")).toBeVisible();
  await checkScreen(owner);

  const first = await createTheo(owner);
  await checkScreen(owner);

  const barber = await otherBrowser(browser);
  await signIn(barber, BARBER_EMAIL, first);
  await expect(barber.getByText("Barber", { exact: true })).toBeVisible();
  await expect(link(barber, "Staff accounts")).toHaveCount(0);
  await checkScreen(barber);
  await barber.goto("/staff/accounts");
  await expect(heading(barber)).toHaveText("Staff home");

  // The barber's own password.
  const chosen = "theo-chose-this-one";
  await link(barber, "Change password").click();
  await input(barber, "Current password").fill("not-the-password");
  await input(barber, "New password").fill(chosen);
  await input(barber, "Confirm new password").fill(chosen);
  await button(barber, "Change password").click();
  await expect(barber.getByText("Current password is wrong.")).toBeVisible();
  await checkScreen(barber);
  await input(barber, "Current password").fill(first);
  await input(barber, "New password").fill(chosen);
  await input(barber, "Confirm new password").fill(chosen);
  await button(barber, "Change password").click();
  // Still signed in: the new session cookie is read in the same request.
  await expect(heading(barber)).toHaveText("Password changed");
  await checkScreen(barber);
  await link(barber, "Back to staff home").click();
  await button(barber, "Sign out").click();
  await expect(heading(barber)).toHaveText("Staff sign-in");
  await submitSignIn(barber, BARBER_EMAIL, first);
  await expect(alertWithText(barber, "Wrong email or password")).toBeVisible();
  await signIn(barber, BARBER_EMAIL, chosen);

  // The owner resets it, which signs the barber out.
  await link(owner, "Done").click();
  await link(owner, "Reset password for Theo").click();
  await expect(heading(owner)).toHaveText("Reset Theo's password?");
  await checkScreen(owner);
  await button(owner, "Reset password").click();
  await expect(heading(owner)).toHaveText("Password reset");
  const second = await shownPassword(owner);
  await barber.goto("/staff");
  await expect(barber).toHaveURL(/\/staff\/sign-in$/);
  await signIn(barber, BARBER_EMAIL, second);

  // And deletes the account.
  await link(owner, "Done").click();
  await link(owner, "Delete account for Theo").click();
  await expect(heading(owner)).toHaveText("Delete Theo's account?");
  await checkScreen(owner);
  await button(owner, "Yes, delete account").click();
  await expect(heading(owner)).toHaveText("Account deleted");
  await expect(owner.getByText("1 upcoming appointment is still booked")).toBeVisible();
  await expect(link(owner, "else@example.com")).toBeVisible();
  await checkScreen(owner);
  await link(owner, "Back to staff accounts").click();
  await expect(link(owner, "Create account for Theo")).toBeVisible();
  // The list can be opened again.
  await link(owner, "See appointments for Theo").click();
  await expect(heading(owner)).toHaveText("Theo's appointments");
  await expect(link(owner, "else@example.com")).toBeVisible();
  await checkScreen(owner);

  await barber.goto("/staff");
  await expect(barber).toHaveURL(/\/staff\/sign-in$/);
  await submitSignIn(barber, BARBER_EMAIL, second);
  await expect(alertWithText(barber, "Wrong email or password")).toBeVisible();

  await chooseService(barber);
  await expect(barber.getByRole("radio", { name: /^Marco( |$)/ })).toBeAttached();
  await expect(barber.getByRole("radio", { name: /^Theo( |$)/ })).toHaveCount(0);
});

test("a hidden barber is made bookable again, and a deletion with nothing booked", async ({ page }) => {
  await signIn(page, E2E_OWNER_EMAIL, ownerPassword());
  await createTheo(page);
  await link(page, "Done").click();
  await link(page, "Delete account for Theo").click();
  await button(page, "Yes, delete account").click();
  await expect(page.getByText("No upcoming appointments")).toBeVisible();
  await checkScreen(page);
  await link(page, "Back to staff accounts").click();
  await link(page, "Create account for Theo").click();
  await expect(page.getByText("Theo is hidden from online booking.")).toBeVisible();
  await checkScreen(page);
});

test("leaving a new password with Back does not bring it back", async ({ page }) => {
  await signIn(page, E2E_OWNER_EMAIL, ownerPassword());
  await link(page, "Staff accounts").click();
  await link(page, "Create account for Theo").click();
  await input(page, "Email").fill(BARBER_EMAIL);
  await button(page, "Create account").click();
  await expect(heading(page)).toHaveText("Account created");
  await page.goBack();
  await expect(heading(page)).toHaveText("Staff accounts");

  await link(page, "Reset password for Theo").click();
  await button(page, "Reset password").click();
  await expect(heading(page)).toHaveText("Password reset");
  await page.goBack();
  await expect(heading(page)).toHaveText("Staff accounts");
  await link(page, "Reset password for Theo").click();
  await expect(heading(page)).toHaveText("Reset Theo's password?");
  await expect(page.getByText(GENERATED)).toHaveCount(0);
});
