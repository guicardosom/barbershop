import { expect, test } from "@playwright/test";

// Deliberately does not touch the database, so it passes in CI
// with a placeholder DATABASE_URL.
test("home page shows the status and leads to booking", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: "A good haircut, booked in a minute." }),
  ).toBeVisible();
  // The status follows the real clock, so any of its forms is right.
  await expect(page.getByRole("status")).toHaveText(
    /^(Open now, until|Closed for lunch, back at|Closed, opens (today|Tuesday|Wednesday|Thursday|Friday|Saturday) at) \d{1,2} [ap]m$/,
  );
  await expect(page.getByRole("link", { name: "Book an appointment" })).toHaveAttribute(
    "href",
    "/book",
  );
});

test("no page can be framed, and private pages keep their own headers too", async ({ request }) => {
  const home = (await request.get("/")).headers();
  expect(home["content-security-policy"]).toBe("frame-ancestors 'none'");
  expect(home["x-frame-options"]).toBe("DENY");
  expect(home["x-content-type-options"]).toBe("nosniff");
  expect(home["x-powered-by"]).toBeUndefined();

  const staff = (await request.get("/staff/sign-in")).headers();
  expect(staff["x-frame-options"]).toBe("DENY");
  expect(staff["referrer-policy"]).toBe("no-referrer");
});
