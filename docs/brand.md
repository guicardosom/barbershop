# Brand and design

The shop is made up. Its name, phone number and address are placeholders.

| Item    | Value                                                                    |
|---------|--------------------------------------------------------------------------|
| Name    | Kingsman Barbershop                                                      |
| Phone   | (416) 555-0123 (fictional: 555-0100 to 555-0199 is reserved for fiction) |
| Address | `[SHOP ADDRESS], Toronto, ON` (placeholder)                              |

All three live in one place, `src/lib/shop.ts`.

**Name check (Dec 21, 2026):** a web search for "Kingsman Barbershop" Toronto found no shop with that name. The name is also a film franchise, and the search was not exhaustive, so look on Google Maps before using it anywhere public.

## Design

The screens are in `docs/design/`, named `NN-<screen>[-<state>][-desktop].png`: a two-digit prefix in flow order, kebab-case, mobile (360 px) unsuffixed, and `-desktop` for the 1280 px version. Errors are `06-error-<case>.png`. Cancel and reschedule are `07-manage*` and `08-*`, and the emails `09-email*`. Staff screens are `10-*` to `13-*` (sign-in and accounts), `14-day-*`, `15-walk-in-*` and `16-time-off-*`. Owner management is `17-services-*`, `18-barbers-*` and `19-customers-*` (not built any more, D-103). The home page is `00-home*.png`; the app writes times with "am" and "pm" (older screen images show "a.m." and "p.m."). Colours, fonts, radius and component styles are in `src/app/globals.css` (Tailwind `@theme`). Fonts are Fraunces (headings) and Inter (body) through `next/font`.

The step 4 design choices that later steps must keep (one `/book` route, "Any barber" first, the week strip, the confirmation text) are recorded in `docs/decisions.md`, "Booking screens" (D-53 to D-65).
