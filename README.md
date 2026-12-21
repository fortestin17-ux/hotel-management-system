# Hotel Management System

A property management system (PMS) and guest booking website for hotels, resorts and lodges, in one codebase. Guests search and book online; staff run the front desk, housekeeping, pricing and finance from an admin console.

**Stack:** React 19 · TypeScript · Vite · Tailwind CSS 4 · i18next (11 languages) · Supabase (Postgres, Auth, Realtime, Edge Functions) · Vitest

## Run it in two minutes — no database needed

```bash
npm install
npm run dev        # http://localhost:3000
```

With no environment variables set, the app runs in **demo mode**: sample properties, rooms and bookings are loaded in the browser, and sign-in uses built-in demo accounts. Nothing leaves your machine.

| Portal | URL | Demo sign-in |
|---|---|---|
| Guest website | `/customer/home` | `sophia.m` / `SampleDemo#Guest2026` |
| Admin console | `/admin` | `admin` / `SampleDemo#Admin2026` |
| Front desk | `/admin` | `reception` / `SampleDemo#Front2026` |
| Housekeeping | `/admin` | `cleaner` / `SampleDemo#Keep2026` |

To use a real backend, copy `.env.example` to `.env.local`, add your Supabase URL and anon key, and apply the SQL in `supabase/migrations/`. Details: [docs/SETUP.md](docs/SETUP.md).

## Features

- **Guest website** – multi-property catalogue, availability search, booking wizard with optional extras, dining and enquiry forms, gallery and FAQ, guest accounts, and manage-by-link (view, change or cancel a booking).
- **Admin console** – dashboard KPIs, tape-chart calendar, reservations, room and rate management, seasonal pricing and availability restrictions, payments and invoices, finance ledger and end-of-day close, analytics reports.
- **Front desk** – arrivals, departures, walk-ins, check-in and check-out, room assignment, no-show handling, change-request queue.
- **Housekeeping** – room status board and per-attendant task queue with no access to guest or revenue data.
- **Staff and roles** – owner, admin, manager, reception and housekeeping, enforced in the database with row-level security; per-property access and manager refund limits.
- **Money handling** – GST-inclusive pricing, deposits, partial payments, refunds, overpayment credit, cancellation policy and fee waivers.
- **Notifications** – queued booking, cancellation and change emails sent by an Edge Function.
- **11 languages** – English, Chinese (Simplified and Hong Kong), Arabic (right-to-left), Vietnamese, Korean, Hindi, Punjabi, Greek, Italian, Tagalog.

Full feature list: [docs/FEATURES.md](docs/FEATURES.md).

## Commands

| Command | Does |
|---|---|
| `npm run dev` | Dev server on port 3000 |
| `npm run build` | Production build to `dist/` |
| `npm run preview` | Serve the built bundle |
| `npm run lint` | TypeScript check |
| `npm run test` | Unit and integration tests |
| `npm run check-i18n` | Validate translations across all locales |
| `npm run verify` | Lint, translations, tests and build |

## Project layout

```
src/
  components/   customer, admin, reception, housekeeping, common
  services/     auth, data repository, permissions, store, Supabase client
  utils/        booking engine, folio, cancellation policy, formatters
  i18n/         i18next config and locale files
  data/         demo dataset
supabase/
  migrations/   ordered SQL: schema, constraints, RLS, functions
  functions/    Edge Functions (send-emails, hub-webhook)
tests/          Vitest suite
```
