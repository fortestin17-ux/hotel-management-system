# Features

## Guest website
- Property catalogue with room types, amenities, galleries and rates in AUD (GST-inclusive).
- Availability search by dates, adults and children; live pricing by season and rate plan.
- Booking wizard: guest details, optional extras priced from the hotel's price list, deposit and payment record.
- Guest accounts (email and password, or Google), username sign-in, password reset.
- Manage a booking by link: view details, update contact details and requests, request a change, cancel under the cancellation policy.
- Dining table requests, contact enquiries, experiences, gallery, about and FAQ pages.

## Admin console
- Dashboard KPIs: occupancy, arrivals, departures, revenue.
- Tape-chart calendar of room units by night.
- Reservations: search, filter, assign or move rooms, check in, check out, cancel, mark no-show, waive fees.
- Older-booking search for history beyond the ledger window.
- Rooms and room units; maintenance blocks that prevent bookings.
- Pricing: rate plans, seasonal rates, availability restrictions, optional extras price list.
- Payments and invoices: record payments, refunds, settle balance, overpayment credit, tax invoices with business details.
- Finance ledger and end-of-day close with expected cash.
- Analytics reports with CSV export; guest-list export (owner only, logged).
- Enquiries inbox and change-request queue.
- Staff directory: roles, property access, owner transfer; manager refund limit.
- Audit log of sensitive actions.

## Front desk and housekeeping
- Reception portal: today's arrivals and departures, walk-in booking.
- Housekeeping portal: room status board and task queue showing no guest names, contacts or money.

## Roles
| Role | Reach |
|---|---|
| Owner | Everything, including organisation settings and ownership transfer |
| Admin | Operations plus staff and settings (legacy role) |
| Manager | Operations, pricing, reporting, refunds up to a limit |
| Reception | Front desk, bookings, guests, payments; cannot change prices |
| Housekeeping | Room status and own tasks only |

Roles are read from the database on every session; the interface only mirrors them.

## Booking integrity (enforced in the database)
- A half-open date range per stay with an exclusion constraint: overlapping stays on one room cannot exist.
- GST is a generated column (one eleventh of the tax-inclusive total).
- Payments are unique per provider reference, so a replayed webhook cannot double-credit.
- Online booking limits (days ahead, unpaid bookings per guest) and throttled username lookup.
- Row-level security on every table.

## Languages
English, Simplified Chinese, Hong Kong Chinese, Arabic (RTL), Vietnamese, Korean, Hindi, Punjabi, Greek, Italian, Tagalog. English is the fallback.

## Tech stack
React 19, TypeScript, Vite, Tailwind CSS 4, i18next, Motion, Lucide icons; Supabase (Postgres 15+, Auth, Realtime, Edge Functions on Deno); Vitest and Testing Library; deployable as static files to any host (Cloudflare Pages configuration included).
