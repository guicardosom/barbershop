# Case study: a barbershop that cannot be double-booked

A portfolio project. The shop is made up; the software is real and running at [barbershop-jet-ten.vercel.app](https://barbershop-jet-ten.vercel.app).

## The problem

A small barbershop takes bookings by phone. Customers want to book from their own phone in under a minute, without an account. The barbers need to see their day, and the owner needs to control services, hours and time off. Above all, two people must never get the same chair at the same time.

## What was built

- Guests book, cancel and reschedule by a private link.
- Barbers see their day, add walk-ins, ask for time off and mark visits done or no-show.
- The owner approves time off and manages services, barbers, hours and logins.
- Emails confirm and remind, and are retried when they fail.

## Never double-booked

Checking for a free time and then saving the booking leaves a gap: two requests can both see the time as free. Two things close it.

1. **The database refuses overlaps.** A PostgreSQL exclusion constraint on barber and time range rejects the second booking, whatever the application code does (D-30).
2. **A row lock covers what the constraint cannot see.** Time off lives in another table. Every change that books, moves or blocks time first locks the barber's row, so approving time off and booking into it cannot both succeed (D-32).

The database tests run real simultaneous requests against PostgreSQL, because a mocked database would prove nothing here.

## Other decisions worth reading

| Decision | Instead of | What it costs |
|----------|-----------|---------------|
| A bot check and rate limits (D-07) | One-time codes by email or text | A determined person can still make false bookings |
| The shop never cancels; it offers another barber (D-95) | Cancelling when a barber is away | A booking can wait for an answer |
| A link holds the key to a booking; only its hash is stored (D-44) | Customer accounts | Anyone with the link can change the booking |
| Emails queued in the database (D-79) | A queue service | Retries run once a day |
| Details erased 30 days after the visit (D-103) | Keeping a customer history | An old visit cannot be traced to a person |

Every decision, with its reason and tradeoff, is in [decisions.md](decisions.md).

## Quality

- Unit tests for the availability rules, including daylight saving changes.
- Database tests against PostgreSQL, run as the app's limited role.
- End-to-end tests in a browser against a production build, with accessibility checks.
- The same checks run in CI, and releases go through it.

## Limits

- **Email reaches only the developer's own address** until there is a sending domain (D-82).
- **No screen reader testing yet.** Automated checks and a keyboard walk pass, which is not the same thing.
- **The first request after a quiet spell is slow** on free hosting: a slot lookup took 1.8 seconds cold and about 0.15 seconds warm (measured December 2026). The target is under 1 second.
- **One shop, one location**, and no online payments.

## Next

Deposits with Stripe in test mode, owner reports and text reminders are planned for version 2. See [plan.md](plan.md).
