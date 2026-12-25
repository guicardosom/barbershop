import { describe, expect, it } from "vitest";
import { renderEmail, renderTimeOffRequest, type EmailDetails } from "./render";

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
    expect(email.subject).toBe("Your booking is confirmed: Tuesday, January 5 at 10:00 am");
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

  it("says when online changes close, or that they already have", () => {
    expect(renderEmail(details).text).toContain("until Tuesday, January 5 at 8:00 am");
    const late = renderEmail({ ...details, changesClosed: true });
    expect(late.text).toContain("Online changes are closed");
    expect(late.text).not.toContain("online until");
  });

  it("says where a moved booking was before", () => {
    const email = renderEmail({
      ...details,
      kind: "rescheduled",
      previous: { startsAt: new Date("2027-01-04T16:00:00Z"), barberName: "Marco" },
    });
    expect(email.text).toContain("Previously: Marco, Monday, January 4, 11:00 am – 11:30 am.");
  });

  it("does not say tomorrow for a reminder sent on the day", () => {
    const early = renderEmail({ ...details, kind: "reminder" });
    expect(early.subject).toContain("is tomorrow at 10:00 am");
    const late = renderEmail({ ...details, kind: "reminder", sameDay: true });
    expect(late.subject).toContain("is today at 10:00 am");
    expect(late.text).not.toContain("tomorrow");
  });

  it("offers another barber without saying the booking is cancelled", () => {
    const email = renderEmail({ ...details, kind: "barber_unavailable", proposedName: "Marco" });
    expect(email.subject).toBe("Dana is not available on Tuesday, January 5");
    expect(email.text).toContain("Marco is free at the same time.");
    expect(email.text).toContain("Your booking is not cancelled.");
    expect(email.text).toContain("Open your booking: https://example.com/book/manage/abc");
  });

  it("asks for another time when nobody is free", () => {
    const email = renderEmail({ ...details, kind: "barber_unavailable" });
    expect(email.text).toContain("Open your booking to pick another time.");
  });
});

describe("renderTimeOffRequest", () => {
  it("names the barber and the dates, with the link", () => {
    const email = renderTimeOffRequest({
      barberName: "Dana <b>",
      startsAt: new Date("2027-01-05T15:00:00Z"),
      endsAt: new Date("2027-01-05T17:00:00Z"),
      url: "https://example.com/staff/time-off",
    });
    expect(email.text).toContain("From: Tuesday, January 5 at 10:00 am");
    expect(email.text).toContain("Review the request: https://example.com/staff/time-off");
    expect(email.html).toContain("Dana &lt;b&gt;");
  });
});
