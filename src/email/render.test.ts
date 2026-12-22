import { describe, expect, it } from "vitest";
import { renderEmail, type EmailDetails } from "./render";

const details: EmailDetails = {
  kind: "confirmation",
  serviceName: "Haircut & <beard>",
  barberName: "Dana",
  startsAt: new Date("2027-01-05T15:00:00Z"),
  endsAt: new Date("2027-01-05T15:30:00Z"),
  priceCents: 3500,
  url: "https://example.com/book/manage/abc",
};

describe("renderEmail", () => {
  it("shows Toronto times and the link in both versions", () => {
    const email = renderEmail(details);
    expect(email.subject).toBe("Booking confirmed: Tuesday, January 5 at 10:00 am");
    for (const body of [email.html, email.text]) {
      expect(body).toContain("10:00 am – 10:30 am");
      expect(body).toContain("https://example.com/book/manage/abc");
      expect(body).toContain("$35");
    }
  });

  it("keeps the shop's clock time across daylight saving", () => {
    // 10:00 in Toronto is 15:00Z before 14 March 2027 and 14:00Z after.
    const email = renderEmail({
      ...details,
      startsAt: new Date("2027-03-16T14:00:00Z"),
      endsAt: new Date("2027-03-16T14:30:00Z"),
    });
    expect(email.subject).toContain("10:00 am");
  });

  it("escapes the HTML version", () => {
    const email = renderEmail(details);
    expect(email.html).toContain("Haircut &amp; &lt;beard&gt;");
    expect(email.html).not.toContain("<beard>");
  });

  it("offers to book again, not to change, once cancelled", () => {
    const email = renderEmail({ ...details, kind: "cancelled", url: "https://example.com/book" });
    expect(email.text).toContain("Book again: https://example.com/book");
    expect(email.text).not.toContain("Change or cancel");
  });
});
