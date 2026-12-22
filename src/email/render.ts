// The four emails, as HTML and plain text. Pure: no database and no clock.
//
// Nothing the customer typed goes into an email, not even their name: the
// booking form is public and the address is not verified, so it could be used to
// send someone else's words from the shop (docs/decisions.md, D-80).
import { formatDayHeadingAt, formatPrice, formatTime, formatTimeRange } from "../booking/display";
import { SHOP } from "../lib/shop";
import type { EmailKind } from "./queue";

export type EmailContent = { subject: string; html: string; text: string };

export type EmailDetails = {
  kind: EmailKind;
  serviceName: string;
  barberName: string;
  startsAt: Date;
  endsAt: Date;
  priceCents: number;
  /** The private manage link. For a cancelled booking, the booking page. */
  url: string;
};

const HEADINGS: Record<EmailKind, { subject: string; heading: string }> = {
  confirmation: { subject: "Booking confirmed", heading: "You're booked" },
  reminder: { subject: "Booking reminder", heading: "See you soon" },
  rescheduled: { subject: "Booking moved", heading: "Your booking has a new time" },
  cancelled: { subject: "Booking cancelled", heading: "Your booking is cancelled" },
};

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

export function renderEmail(details: EmailDetails): EmailContent {
  const { kind, startsAt, endsAt, url } = details;
  const { subject, heading } = HEADINGS[kind];
  const day = formatDayHeadingAt(startsAt);
  const rows: [string, string][] = [
    ["Service", details.serviceName],
    ["Barber", details.barberName],
    ["When", `${day}, ${formatTimeRange(startsAt, endsAt)} (Toronto time)`],
    ["Price", `${formatPrice(details.priceCents)}, paid in the shop`],
  ];
  const cancelled = kind === "cancelled";
  const note = cancelled
    ? "Nothing more to do. You can book another time whenever you like."
    : "You can change or cancel online until 2 hours before. Keep this link private.";
  const action = cancelled ? "Book again" : "Change or cancel";

  const text = [
    heading,
    "",
    ...rows.map(([label, value]) => `${label}: ${value}`),
    "",
    note,
    `${action}: ${url}`,
    "",
    SHOP.name,
    SHOP.address,
    SHOP.phone,
  ].join("\n");

  const html = `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#ffffff;color:#1f1f1f;font-family:Arial,sans-serif;font-size:16px;line-height:1.5">
<h1 style="font-size:22px">${escapeHtml(heading)}</h1>
<table role="presentation" cellpadding="0" cellspacing="0">
${rows
  .map(
    ([label, value]) =>
      `<tr><td style="padding:4px 16px 4px 0;vertical-align:top">${escapeHtml(label)}</td><td style="padding:4px 0"><strong>${escapeHtml(value)}</strong></td></tr>`,
  )
  .join("\n")}
</table>
<p>${escapeHtml(note)}</p>
<p><a href="${escapeHtml(url)}">${escapeHtml(action)}</a></p>
<p>${escapeHtml(SHOP.name)}<br>${escapeHtml(SHOP.address)}<br>${escapeHtml(SHOP.phone)}</p>
</body>
</html>`;

  return { subject: `${subject}: ${day} at ${formatTime(startsAt)}`, html, text };
}
