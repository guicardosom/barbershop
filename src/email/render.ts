// The four emails, as HTML and plain text (docs/design/09-email*). Pure: no
// database and no clock.
//
// Nothing the customer typed goes into an email, not even their name: the
// booking form is public and the address is not verified, so it could be used to
// send someone else's words from the shop (docs/decisions.md, D-80).
import { CHANGE_CUTOFF_HOURS } from "../booking/config";
import {
  formatDayHeadingAt,
  formatPrice,
  formatTime,
  formatTimeRange,
} from "../booking/display";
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
  /** For "rescheduled": where the booking moved from. */
  previous?: { startsAt: Date; barberName: string };
  /** Less than the cut-off is left, so the booking can no longer be changed online. */
  changesClosed?: boolean;
  /** The appointment is today, for a reminder that was sent late. */
  sameDay?: boolean;
};

function wording(details: EmailDetails) {
  const { kind, serviceName, barberName, startsAt, sameDay } = details;
  const day = formatDayHeadingAt(startsAt);
  const time = formatTime(startsAt);
  const summary = `${serviceName} with ${barberName}. Pay in the shop.`;
  const when = sameDay ? "today" : "tomorrow";
  switch (kind) {
    case "confirmation":
      return {
        subject: `Your booking is confirmed: ${day} at ${time}`,
        preview: summary,
        heading: "Your booking is confirmed",
        intro: "Here are the details of your appointment.",
      };
    case "reminder":
      return {
        subject: `Reminder: your ${serviceName.toLowerCase()} is ${when} at ${time}`,
        preview: `${day}, ${time}, Toronto time.`,
        heading: `See you ${when}`,
        intro: `This is a reminder of your appointment ${when}.`,
      };
    case "rescheduled":
      return {
        subject: `Your booking has moved to ${day} at ${time}`,
        preview: summary,
        heading: "Your booking was rescheduled",
        intro: "Here are the new details of your appointment.",
      };
    case "cancelled":
      return {
        subject: "Your booking is cancelled",
        preview: `${serviceName} on ${day} at ${time}.`,
        heading: "Your booking is cancelled",
        intro: "This appointment is cancelled. There is nothing to pay.",
      };
  }
}

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

// The colours of src/app/globals.css: mail clients do not read CSS variables.
const INK = "#1d1916";
const MUTED = "#5e554d";
const PINE = "#1f4a40";
const LINE = "#e3d9cb";
const CREAM = "#fbf7f1";
const SERIF = "Georgia,'Times New Roman',serif";

export function renderEmail(details: EmailDetails): EmailContent {
  const { kind, startsAt, endsAt, url, previous } = details;
  const { subject, preview, heading, intro } = wording(details);
  const cancelled = kind === "cancelled";
  const rows: [string, string][] = [
    ["Service", `${details.serviceName} · ${Math.round((endsAt.getTime() - startsAt.getTime()) / 60_000)} min`],
    ["Barber", details.barberName],
    ["Date", formatDayHeadingAt(startsAt)],
    ["Time", `${formatTimeRange(startsAt, endsAt)} (Toronto time)`],
    ["Price", `${formatPrice(details.priceCents)}${cancelled ? "" : ". Pay in the shop."}`],
    ["Address", SHOP.address],
  ];
  const moved = previous
    ? `Previously: ${previous.barberName}, ${formatDayHeadingAt(previous.startsAt)}, ${formatTimeRange(
        previous.startsAt,
        new Date(previous.startsAt.getTime() + (endsAt.getTime() - startsAt.getTime())),
      )}. That time is free again.`
    : null;
  const action = cancelled ? "Book again" : "Change or cancel";
  const cutoff = new Date(startsAt.getTime() - CHANGE_CUTOFF_HOURS * 3_600_000);
  const note = cancelled
    ? null
    : details.changesClosed
      ? `Online changes are closed for this appointment. To change or cancel, call the shop at ${SHOP.phone}.`
      : `You can change or cancel online until ${formatDayHeadingAt(cutoff)} at ${formatTime(cutoff)} (Toronto time). Keep this email: the button is the way back to your booking.`;
  const footer = `${SHOP.name} is a demo. The shop is not real. Questions? Call the shop at ${SHOP.phone}.`;

  const text = [
    heading,
    "",
    intro,
    "",
    ...rows.map(([label, value]) => `${label}: ${value}`),
    ...(moved ? ["", moved] : []),
    "",
    `${action}: ${url}`,
    ...(note ? ["", note] : []),
    "",
    footer,
  ].join("\n");

  const paragraph = (value: string, style = "") =>
    `<p style="margin:16px 0 0;${style}">${escapeHtml(value)}</p>`;
  const html = `<!doctype html>
<html lang="en">
<body style="margin:0;padding:16px;background:${CREAM};color:${INK};font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5">
<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(preview)}</div>
<div style="max-width:540px;margin:0 auto;background:#ffffff;border:1px solid ${LINE};border-top:8px solid ${PINE};padding:24px">
<p style="margin:0;font-family:${SERIF};font-size:20px;font-weight:bold">${escapeHtml(SHOP.name)}</p>
<h1 style="margin:24px 0 0;font-family:${SERIF};font-size:28px;line-height:1.25">${escapeHtml(heading)}</h1>
${paragraph(intro)}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;border-collapse:collapse">
${rows
  .map(
    ([label, value]) =>
      `<tr><td style="width:34%;padding:10px 12px 10px 0;border-bottom:1px solid ${LINE};vertical-align:top;font-size:14px;color:${MUTED}">${escapeHtml(label)}</td><td style="padding:10px 0;border-bottom:1px solid ${LINE}"><strong>${escapeHtml(value)}</strong></td></tr>`,
  )
  .join("\n")}
</table>
${moved ? paragraph(moved, `color:${MUTED}`) : ""}
<p style="margin:24px 0 0"><a href="${escapeHtml(url)}" style="display:block;padding:14px;border-radius:10px;background:${PINE};color:#ffffff;font-weight:bold;text-align:center;text-decoration:none">${escapeHtml(action)}</a></p>
<p style="margin:12px 0 0;font-size:14px;color:${MUTED}">Or open this link: <a href="${escapeHtml(url)}" style="color:${PINE};word-break:break-all">${escapeHtml(url)}</a></p>
${note ? paragraph(note) : ""}
<p style="margin:24px 0 0;padding-top:16px;border-top:1px solid ${LINE};font-size:14px;color:${MUTED}">${escapeHtml(footer)}</p>
</div>
</body>
</html>`;

  return { subject, html, text };
}
