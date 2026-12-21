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

The screens are in `docs/design/`, named `NN-<screen>[-<state>][-desktop].png`: a two-digit prefix in flow order, kebab-case, mobile (360 px) unsuffixed, and `-desktop` for the 1280 px version. Errors are `06-error-<case>.png`. Colours, fonts, radius and component styles are in `src/app/globals.css` (Tailwind `@theme`). Fonts are Fraunces (headings) and Inter (body) through `next/font`.

Step 4 choices that later steps must keep:

- The booking flow is one route, `/book`, with four steps: service, barber, date and time, details. The confirmation is not a numbered step.
- "Any barber" is the first and pre-selected option. The confirmation names the barber who was assigned.
- The date picker is a week strip. It never marks days that have free times.
- Confirmation version 1 tells the customer to call the shop. Step 5 replaces that line with the email note and removes the phone line (see `src/lib/shop.ts`).
