-- 0001: Core schema: enums, tables, constraints, indexes, updated_at triggers

begin;

-- ---------------------------------------------------------------------
-- 0. Extensions
-- ---------------------------------------------------------------------

-- Required for the EXCLUDE constraint in migration 0002 (gist index on a
-- scalar column alongside a range column).
create extension if not exists btree_gist;

-- pgcrypto supplies gen_random_uuid() on older Postgres versions.
create extension if not exists pgcrypto;

set local search_path = public;

-- ---------------------------------------------------------------------
-- 1. Enumerated types
-- ---------------------------------------------------------------------
-- Guarded individually so a re-run does not abort.

do $$ begin
  create type public.staff_role as enum
    ('owner', 'admin', 'manager', 'reception', 'housekeeping');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.property_type as enum
    ('luxury_resort', 'boutique_hotel', 'serviced_apartments', 'alpine_lodge', 'glamping_resort');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.housekeeping_status as enum
    ('clean', 'dirty', 'in_cleaning', 'inspected', 'out_of_service');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.booking_status as enum
    ('pending', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'no_show');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_status as enum
    ('pending', 'deposit_paid', 'paid', 'refunded', 'failed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.booking_source as enum
    ('direct_website', 'phone', 'walk_in', 'booking_com', 'expedia', 'airbnb');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.task_status as enum ('pending', 'in_progress', 'completed', 'cancelled');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- 2. Shared trigger function
-- ---------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Tenancy: organisations, properties, staff
-- ---------------------------------------------------------------------

create table if not exists public.organisations (
  id             uuid primary key default gen_random_uuid(),
  name           text        not null,
  legal_name     text,
  abn            text,
  country_code   char(2)     not null default 'AU',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint organisations_name_not_blank check (length(btrim(name)) > 0),
  -- Australian Business Number: 11 digits when supplied.
  constraint organisations_abn_format check (abn is null or abn ~ '^[0-9]{11}$')
);

create table if not exists public.properties (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null
                  references public.organisations(id) on delete restrict,
  code            text not null,
  name            text not null,
  type            public.property_type not null,
  tagline         text,
  description     text,
  address_line    text,
  locality        text,
  state_code      text,
  postcode        text,
  country_code    char(2) not null default 'AU',
  -- IANA zone, e.g. 'Australia/Sydney'. Nightly boundaries and daily
  -- operational reports are computed in this zone.
  time_zone       text not null default 'Australia/Sydney',
  currency_code   char(3) not null default 'AUD',
  phone           text,
  email           text,
  check_in_time   time not null default '14:00',
  check_out_time  time not null default '10:00',
  hero_image_url  text,
  rating          numeric(2,1),
  review_count    integer not null default 0,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint properties_code_unique_per_org unique (organisation_id, code),
  constraint properties_rating_range check (rating is null or (rating >= 0 and rating <= 5)),
  constraint properties_review_count_non_negative check (review_count >= 0),
  constraint properties_currency_aud check (currency_code = 'AUD'),
  constraint properties_email_format check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);

create index if not exists properties_organisation_idx
  on public.properties (organisation_id) where is_active;

-- Staff membership is the authority for administrative access. The frontend
-- never decides a role; authContext.tsx reads this table.
create table if not exists public.staff_memberships (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  organisation_id uuid not null
                  references public.organisations(id) on delete cascade,
  role            public.staff_role not null,
  -- Null means the membership covers every property in the organisation.
  property_id     uuid references public.properties(id) on delete cascade,
  is_active       boolean not null default true,
  invited_by      uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  -- One membership row per user per organisation keeps role resolution
  -- unambiguous (authContext uses maybeSingle()).
  constraint staff_memberships_user_org_unique unique (user_id, organisation_id)
);

create index if not exists staff_memberships_user_idx
  on public.staff_memberships (user_id) where is_active;
create index if not exists staff_memberships_org_idx
  on public.staff_memberships (organisation_id, role) where is_active;

-- ---------------------------------------------------------------------
-- 4. Guests and customer profiles
-- ---------------------------------------------------------------------

-- A profile row per authenticated guest. Separate from `guests` so that a
-- walk-in without a login can still be recorded.
create table if not exists public.customer_profiles (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  full_name    text,
  phone        text,
  locale       text not null default 'en',
  marketing_opt_in boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.guests (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null
                  references public.organisations(id) on delete cascade,
  -- Set when the guest holds an account; null for walk-ins and phone bookings.
  user_id         uuid references auth.users(id) on delete set null,
  full_name       text not null,
  email           text,
  phone           text,
  country_code    char(2),
  notes           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint guests_name_not_blank check (length(btrim(full_name)) > 0),
  constraint guests_email_format check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);

create index if not exists guests_org_idx on public.guests (organisation_id);
create index if not exists guests_user_idx on public.guests (user_id);
create index if not exists guests_email_idx on public.guests (lower(email));

-- ---------------------------------------------------------------------
-- 5. Inventory: room types, units, amenities
-- ---------------------------------------------------------------------

create table if not exists public.room_types (
  id             uuid primary key default gen_random_uuid(),
  property_id    uuid not null references public.properties(id) on delete cascade,
  code           text not null,
  name           text not null,
  category       text,
  description    text,
  -- Stored in cents to avoid binary floating-point rounding on money.
  base_rate_cents integer not null,
  max_adults     smallint not null default 2,
  max_children   smallint not null default 0,
  size_sqm       smallint,
  bed_config     jsonb not null default '{}'::jsonb,
  image_url      text,
  min_stay_nights smallint not null default 1,
  max_stay_nights smallint,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint room_types_code_unique_per_property unique (property_id, code),
  constraint room_types_base_rate_positive check (base_rate_cents > 0),
  constraint room_types_max_adults_positive check (max_adults > 0),
  constraint room_types_max_children_non_negative check (max_children >= 0),
  constraint room_types_min_stay_positive check (min_stay_nights > 0),
  constraint room_types_stay_window_sane
    check (max_stay_nights is null or max_stay_nights >= min_stay_nights)
);

create index if not exists room_types_property_idx
  on public.room_types (property_id) where is_active;

create table if not exists public.room_units (
  id            uuid primary key default gen_random_uuid(),
  property_id   uuid not null references public.properties(id) on delete cascade,
  room_type_id  uuid not null references public.room_types(id) on delete restrict,
  room_number   text not null,
  floor         text,
  building      text,
  -- Housekeeping state ONLY. Occupancy is derived from reservations; the two
  -- are deliberately separate concerns.
  status        public.housekeeping_status not null default 'clean',
  notes         text,
  last_cleaned_at timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint room_units_number_unique_per_property unique (property_id, room_number)
);

create index if not exists room_units_property_idx on public.room_units (property_id);
create index if not exists room_units_type_idx on public.room_units (room_type_id);
create index if not exists room_units_status_idx on public.room_units (property_id, status);

create table if not exists public.amenities (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null
                  references public.organisations(id) on delete cascade,
  code            text not null,
  label           text not null,
  icon            text,
  constraint amenities_code_unique_per_org unique (organisation_id, code)
);

create table if not exists public.room_type_amenities (
  room_type_id uuid not null references public.room_types(id) on delete cascade,
  amenity_id   uuid not null references public.amenities(id) on delete cascade,
  primary key (room_type_id, amenity_id)
);

create table if not exists public.property_amenities (
  property_id uuid not null references public.properties(id) on delete cascade,
  amenity_id  uuid not null references public.amenities(id) on delete cascade,
  primary key (property_id, amenity_id)
);

-- ---------------------------------------------------------------------
-- 6. Rates and availability rules
-- ---------------------------------------------------------------------

create table if not exists public.rate_plans (
  id            uuid primary key default gen_random_uuid(),
  property_id   uuid not null references public.properties(id) on delete cascade,
  code          text not null,
  name          text not null,
  description   text,
  -- Fraction of the total required up front, e.g. 0.50 for a half deposit.
  deposit_rate  numeric(4,3) not null default 0.500,
  is_refundable boolean not null default true,
  cancellation_cutoff_hours integer not null default 48,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint rate_plans_code_unique_per_property unique (property_id, code),
  constraint rate_plans_deposit_rate_range check (deposit_rate >= 0 and deposit_rate <= 1),
  constraint rate_plans_cutoff_non_negative check (cancellation_cutoff_hours >= 0)
);

create table if not exists public.seasonal_rates (
  id            uuid primary key default gen_random_uuid(),
  property_id   uuid not null references public.properties(id) on delete cascade,
  room_type_id  uuid references public.room_types(id) on delete cascade,
  name          text not null,
  -- Half-open [start, end): consistent with the nightly booking model.
  period        daterange not null,
  multiplier    numeric(5,3) not null default 1.000,
  min_stay_nights smallint,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint seasonal_rates_multiplier_positive check (multiplier > 0),
  constraint seasonal_rates_period_not_empty check (not isempty(period)),
  constraint seasonal_rates_min_stay_positive
    check (min_stay_nights is null or min_stay_nights > 0)
);

create index if not exists seasonal_rates_lookup_idx
  on public.seasonal_rates using gist (property_id, period);

-- Stop-sell / minimum-stay overrides for a single date.
create table if not exists public.availability_restrictions (
  id            uuid primary key default gen_random_uuid(),
  property_id   uuid not null references public.properties(id) on delete cascade,
  room_type_id  uuid references public.room_types(id) on delete cascade,
  restriction_date date not null,
  closed_to_arrival   boolean not null default false,
  closed_to_departure boolean not null default false,
  stop_sell     boolean not null default false,
  min_stay_nights smallint,
  created_at    timestamptz not null default now(),
  constraint availability_restrictions_unique
    unique (property_id, room_type_id, restriction_date)
);

-- A room withdrawn from sale for works. Enforced alongside reservations by the
-- exclusion constraint in migration 0002.
create table if not exists public.maintenance_blocks (
  id           uuid primary key default gen_random_uuid(),
  property_id  uuid not null references public.properties(id) on delete cascade,
  room_unit_id uuid not null references public.room_units(id) on delete cascade,
  period       daterange not null,
  reason       text not null,
  created_by   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  constraint maintenance_blocks_period_not_empty check (not isempty(period)),
  constraint maintenance_blocks_reason_not_blank check (length(btrim(reason)) > 0)
);

create index if not exists maintenance_blocks_unit_idx
  on public.maintenance_blocks using gist (room_unit_id, period);

-- ---------------------------------------------------------------------
-- 7. Reservations
-- ---------------------------------------------------------------------

-- A short-lived claim on inventory while a guest completes checkout.
create table if not exists public.reservation_holds (
  id            uuid primary key default gen_random_uuid(),
  property_id   uuid not null references public.properties(id) on delete cascade,
  room_type_id  uuid not null references public.room_types(id) on delete cascade,
  room_unit_id  uuid references public.room_units(id) on delete cascade,
  check_in      date not null,
  check_out     date not null,
  session_token text not null,
  expires_at    timestamptz not null,
  created_at    timestamptz not null default now(),
  constraint reservation_holds_nights_positive check (check_out > check_in)
);

create index if not exists reservation_holds_expiry_idx
  on public.reservation_holds (expires_at);

create table if not exists public.reservations (
  id                uuid primary key default gen_random_uuid(),
  organisation_id   uuid not null
                    references public.organisations(id) on delete restrict,
  property_id       uuid not null references public.properties(id) on delete restrict,
  room_type_id      uuid not null references public.room_types(id) on delete restrict,
  -- Null until a physical room is assigned. Such a reservation still consumes
  -- room-type inventory, which the availability function accounts for.
  room_unit_id      uuid references public.room_units(id) on delete set null,
  rate_plan_id      uuid references public.rate_plans(id) on delete set null,
  guest_id          uuid references public.guests(id) on delete set null,
  -- The account that made the booking, used by RLS to scope guest access.
  booked_by_user_id uuid references auth.users(id) on delete set null,

  reference         text not null unique,

  -- Check-in inclusive, check-out exclusive.
  check_in          date not null,
  check_out         date not null,
  nights            integer generated always as (check_out - check_in) stored,

  adults            smallint not null default 1,
  children          smallint not null default 0,

  base_rate_cents       integer not null,
  total_amount_cents    integer not null,
  -- Australian GST is 1/11th of a tax-inclusive amount.
  gst_amount_cents      integer generated always as ((round(total_amount_cents / 11.0))::integer) stored,
  amount_paid_cents     integer not null default 0,
  balance_due_cents     integer generated always as (total_amount_cents - amount_paid_cents) stored,

  booking_status    public.booking_status not null default 'pending',
  payment_status    public.payment_status not null default 'pending',
  source            public.booking_source not null default 'direct_website',

  special_requests  text,
  internal_notes    text,
  checked_in_at     timestamptz,
  checked_out_at    timestamptz,
  cancelled_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),

  constraint reservations_nights_positive check (check_out > check_in),
  constraint reservations_adults_positive check (adults > 0),
  constraint reservations_children_non_negative check (children >= 0),
  constraint reservations_totals_non_negative
    check (base_rate_cents >= 0 and total_amount_cents >= 0 and amount_paid_cents >= 0),
  constraint reservations_not_overpaid check (amount_paid_cents <= total_amount_cents),
  -- A room must be assigned before a guest can be in-house.
  constraint reservations_occupancy_needs_room
    check (booking_status not in ('checked_in', 'checked_out') or room_unit_id is not null),
  constraint reservations_cancelled_at_set
    check ((booking_status = 'cancelled') = (cancelled_at is not null))
);

create index if not exists reservations_property_dates_idx
  on public.reservations (property_id, check_in, check_out);
create index if not exists reservations_unit_idx
  on public.reservations (room_unit_id);
create index if not exists reservations_guest_idx
  on public.reservations (booked_by_user_id);
create index if not exists reservations_status_idx
  on public.reservations (property_id, booking_status);
create index if not exists reservations_unassigned_idx
  on public.reservations (property_id, room_type_id, check_in)
  where room_unit_id is null;

-- ---------------------------------------------------------------------
-- 8. Money: payments, refunds, invoices
-- ---------------------------------------------------------------------

create table if not exists public.payments (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null
                  references public.organisations(id) on delete restrict,
  reservation_id  uuid not null references public.reservations(id) on delete restrict,
  amount_cents    integer not null,
  currency_code   char(3) not null default 'AUD',
  method          text not null default 'card',
  status          public.payment_status not null default 'pending',
  -- Provider reference. UNIQUE so replaying a webhook cannot double-credit a
  -- reservation: idempotency is enforced by the database, not by the handler.
  provider        text,
  provider_intent_id text,
  -- No card data is ever stored. Only the provider's own reference and, at
  -- most, a brand plus last four digits for display.
  card_brand      text,
  card_last4      char(4),
  received_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint payments_amount_positive check (amount_cents > 0),
  constraint payments_currency_aud check (currency_code = 'AUD'),
  constraint payments_last4_digits check (card_last4 is null or card_last4 ~ '^[0-9]{4}$'),
  constraint payments_provider_intent_unique unique (provider, provider_intent_id)
);

create index if not exists payments_reservation_idx on public.payments (reservation_id);

create table if not exists public.refunds (
  id             uuid primary key default gen_random_uuid(),
  payment_id     uuid not null references public.payments(id) on delete restrict,
  amount_cents   integer not null,
  reason         text,
  provider_refund_id text,
  processed_at   timestamptz,
  created_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  constraint refunds_amount_positive check (amount_cents > 0),
  constraint refunds_provider_id_unique unique (provider_refund_id)
);

create table if not exists public.invoices (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null
                  references public.organisations(id) on delete restrict,
  reservation_id  uuid not null references public.reservations(id) on delete restrict,
  invoice_number  text not null unique,
  issued_at       timestamptz not null default now(),
  total_cents     integer not null,
  gst_cents       integer not null,
  pdf_url         text,
  constraint invoices_totals_non_negative check (total_cents >= 0 and gst_cents >= 0)
);

-- ---------------------------------------------------------------------
-- 9. Operations: housekeeping, notifications, audit
-- ---------------------------------------------------------------------

create table if not exists public.housekeeping_tasks (
  id            uuid primary key default gen_random_uuid(),
  property_id   uuid not null references public.properties(id) on delete cascade,
  room_unit_id  uuid not null references public.room_units(id) on delete cascade,
  reservation_id uuid references public.reservations(id) on delete set null,
  task_type     text not null default 'full_clean',
  priority      smallint not null default 2,
  status        public.task_status not null default 'pending',
  assigned_to   uuid references auth.users(id) on delete set null,
  scheduled_for date,
  reported_issues text,
  completed_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint housekeeping_priority_range check (priority between 1 and 3)
);

create index if not exists housekeeping_tasks_property_idx
  on public.housekeeping_tasks (property_id, status);
create index if not exists housekeeping_tasks_assignee_idx
  on public.housekeeping_tasks (assigned_to) where status <> 'completed';

create table if not exists public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  title       text not null,
  body        text,
  category    text not null default 'general',
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);

create index if not exists notifications_user_idx
  on public.notifications (user_id, created_at desc) where read_at is null;

-- Append-only operational record. No UPDATE or DELETE policy is granted on
-- this table in migration 0003, so entries cannot be rewritten from the API.
create table if not exists public.audit_logs (
  id              bigserial primary key,
  organisation_id uuid references public.organisations(id) on delete set null,
  actor_user_id   uuid references auth.users(id) on delete set null,
  action          text not null,
  entity_type     text not null,
  entity_id       text,
  before_state    jsonb,
  after_state     jsonb,
  ip_address      inet,
  created_at      timestamptz not null default now()
);

create index if not exists audit_logs_org_time_idx
  on public.audit_logs (organisation_id, created_at desc);
create index if not exists audit_logs_entity_idx
  on public.audit_logs (entity_type, entity_id);

-- ---------------------------------------------------------------------
-- 10. updated_at triggers
-- ---------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'organisations', 'properties', 'staff_memberships', 'customer_profiles', 'guests',
    'room_types', 'room_units', 'rate_plans', 'seasonal_rates', 'reservations',
    'payments', 'housekeeping_tasks'
  ]
  loop
    execute format(
      'drop trigger if exists set_updated_at on public.%I', t);
    execute format(
      'create trigger set_updated_at before update on public.%I
         for each row execute function public.set_updated_at()', t);
  end loop;
end $$;

commit;

-- =====================================================================
-- !! IMPORTANT - THESE TABLES ARE NOW REACHABLE AND UNPROTECTED !!
-- ---------------------------------------------------------------------
-- `public` is already exposed to the Supabase API, so every table created
-- above is reachable with the public anon key THE MOMENT THIS FILE COMMITS.
-- Nothing is created with RLS yet.
--
-- There is no "expose the schema" step to gate on, which is the one real
-- downside of using `public` with a name suffix instead of a dedicated
-- schema. The protection therefore depends entirely on sequencing:
--
--   Run 0002 and then 0003 IMMEDIATELY after this file, in the same sitting.
--
-- 0003 enables and forces Row Level Security on all 22 tables and adds the
-- access policies. Until it has run, do not insert any real data.
-- =====================================================================
