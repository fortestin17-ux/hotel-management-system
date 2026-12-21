-- 0002: Booking integrity: overlap exclusion, maintenance guards, availability and reservation functions

begin;

set local search_path = public;

-- ---------------------------------------------------------------------
-- 1. Nightly occupancy range
-- ---------------------------------------------------------------------
-- Half-open [check_in, check_out): a guest departing on the 14th and one
-- arriving on the 14th share no night, so back-to-back stays do not collide.

alter table public.reservations
  drop column if exists stay_period;

alter table public.reservations
  add column stay_period daterange
  generated always as (daterange(check_in, check_out, '[)')) stored;

-- ---------------------------------------------------------------------
-- 2. No two live reservations may hold the same room over the same night
-- ---------------------------------------------------------------------
-- Scoped with WHERE so that cancelled and no-show reservations release their
-- room, and so that unassigned reservations (room_unit_id IS NULL) are not
-- constrained here - their inventory is accounted for by
-- `available_unit_count` below.

alter table public.reservations
  drop constraint if exists reservations_no_overlapping_stay;

alter table public.reservations
  add constraint reservations_no_overlapping_stay
  exclude using gist (
    room_unit_id with =,
    stay_period  with &&
  )
  where (room_unit_id is not null and booking_status <> 'cancelled' and booking_status <> 'no_show');

comment on constraint reservations_no_overlapping_stay on public.reservations is
  'Prevents double-booking a physical room. Violation raises SQLSTATE 23P01.';

-- ---------------------------------------------------------------------
-- 3. A room under maintenance cannot be double-blocked
-- ---------------------------------------------------------------------

alter table public.maintenance_blocks
  drop constraint if exists maintenance_blocks_no_overlap;

alter table public.maintenance_blocks
  add constraint maintenance_blocks_no_overlap
  exclude using gist (
    room_unit_id with =,
    period       with &&
  );

-- ---------------------------------------------------------------------
-- 4. A reservation may not be placed on a room that is blocked for works
-- ---------------------------------------------------------------------
-- An EXCLUDE constraint cannot span two tables, so this pair of triggers
-- enforces the cross-table rule in both directions.

create or replace function public.assert_room_not_under_maintenance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.room_unit_id is null
     or new.booking_status in ('cancelled', 'no_show') then
    return new;
  end if;

  if exists (
    select 1
    from public.maintenance_blocks mb
    where mb.room_unit_id = new.room_unit_id
      and mb.period && daterange(new.check_in, new.check_out, '[)')
  ) then
    raise exception
      'Room % is blocked for maintenance during % to %',
      new.room_unit_id, new.check_in, new.check_out
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

drop trigger if exists assert_room_not_under_maintenance on public.reservations;
create trigger assert_room_not_under_maintenance
  before insert or update of room_unit_id, check_in, check_out, booking_status
  on public.reservations
  for each row execute function public.assert_room_not_under_maintenance();

create or replace function public.assert_no_live_reservation_in_block()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.reservations r
    where r.room_unit_id = new.room_unit_id
      and r.booking_status not in ('cancelled', 'no_show')
      and r.stay_period && new.period
  ) then
    raise exception
      'Room % already has a live reservation inside %',
      new.room_unit_id, new.period
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

drop trigger if exists assert_no_live_reservation_in_block on public.maintenance_blocks;
create trigger assert_no_live_reservation_in_block
  before insert or update on public.maintenance_blocks
  for each row execute function public.assert_no_live_reservation_in_block();

-- ---------------------------------------------------------------------
-- 5. Availability
-- ---------------------------------------------------------------------

-- Bookable units of a room type over a date range.
--
-- Subtracts, in order: rooms out of service, rooms blocked for maintenance,
-- rooms already reserved, and reservations of this type that hold inventory
-- without an assigned room. The last term is what the original client-side
-- check omitted, which allowed a room type to be oversold.
create or replace function public.available_unit_count(
  p_property_id  uuid,
  p_room_type_id uuid,
  p_check_in     date,
  p_check_out    date
)
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  with stay as (
    select daterange(p_check_in, p_check_out, '[)') as period
  ),
  sellable as (
    select ru.id
    from public.room_units ru
    where ru.property_id = p_property_id
      and ru.room_type_id = p_room_type_id
      and ru.status <> 'out_of_service'
  ),
  blocked as (
    select distinct mb.room_unit_id
    from public.maintenance_blocks mb, stay
    where mb.room_unit_id in (select id from sellable)
      and mb.period && stay.period
  ),
  taken as (
    select distinct r.room_unit_id
    from public.reservations r, stay
    where r.room_unit_id in (select id from sellable)
      and r.booking_status not in ('cancelled', 'no_show')
      and r.stay_period && stay.period
  ),
  unassigned as (
    select count(*) as n
    from public.reservations r, stay
    where r.property_id = p_property_id
      and r.room_type_id = p_room_type_id
      and r.room_unit_id is null
      and r.booking_status not in ('cancelled', 'no_show')
      and r.stay_period && stay.period
  ),
  held as (
    select count(*) as n
    from public.reservation_holds h, stay
    where h.property_id = p_property_id
      and h.room_type_id = p_room_type_id
      and h.expires_at > now()
      and daterange(h.check_in, h.check_out, '[)') && stay.period
  )
  -- A zero-or-negative stay is never available. Expressed as CASE rather
  -- than a WHERE clause so the function returns 0 instead of NULL.
  select case
    when p_check_out <= p_check_in then 0
    else greatest(
      0,
      (select count(*) from sellable)
        - (select count(*) from blocked)
        - (select count(*) from taken)
        - (select n from unassigned)
        - (select n from held)
    )::integer
  end;
$$;

comment on function public.available_unit_count is
  'Bookable units of a room type for [check_in, check_out). Accounts for out-of-service rooms, maintenance blocks, existing reservations, unassigned reservations and live holds.';

-- ---------------------------------------------------------------------
-- 6. Atomic booking
-- ---------------------------------------------------------------------

-- Creates a reservation inside one transaction.
--
-- CONCURRENCY: the advisory lock serialises concurrent attempts on the same
-- room type, and the EXCLUDE constraint is the backstop if a room is assigned.
-- The lock is transaction-scoped and released on commit or rollback.
--
-- Returns the new reservation id, or raises:
--   'no_availability'   - the room type is sold out for those dates
--   'invalid_stay'      - check_out is not after check_in
--   'below_min_stay'    - shorter than the room type's minimum
--   'above_max_stay'    - longer than the room type's maximum
create or replace function public.create_reservation(
  p_property_id   uuid,
  p_room_type_id  uuid,
  p_check_in      date,
  p_check_out     date,
  p_adults        smallint,
  p_children      smallint,
  p_guest_name    text,
  p_guest_email   text,
  p_guest_phone   text default null,
  p_total_cents   integer default null,
  p_source        public.booking_source default 'direct_website',
  p_special_requests text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_org_id      uuid;
  v_base_rate   integer;
  v_min_stay    smallint;
  v_max_stay    smallint;
  v_nights      integer;
  v_total       integer;
  v_available   integer;
  v_guest_id    uuid;
  v_reservation uuid;
  v_reference   text;
begin
  if p_check_out <= p_check_in then
    raise exception 'invalid_stay' using errcode = 'check_violation';
  end if;

  v_nights := p_check_out - p_check_in;

  select pr.organisation_id, rt.base_rate_cents, rt.min_stay_nights, rt.max_stay_nights
    into v_org_id, v_base_rate, v_min_stay, v_max_stay
  from public.room_types rt
  join public.properties pr on pr.id = rt.property_id
  where rt.id = p_room_type_id
    and rt.property_id = p_property_id
    and rt.is_active
    and pr.is_active;

  if v_org_id is null then
    raise exception 'unknown_room_type' using errcode = 'foreign_key_violation';
  end if;

  if v_nights < v_min_stay then
    raise exception 'below_min_stay' using errcode = 'check_violation';
  end if;

  if v_max_stay is not null and v_nights > v_max_stay then
    raise exception 'above_max_stay' using errcode = 'check_violation';
  end if;

  -- Serialise concurrent bookings of the same room type. Two simultaneous
  -- requests queue here instead of both reading the same availability.
  perform pg_advisory_xact_lock(hashtextextended(p_room_type_id::text, 0));

  v_available := public.available_unit_count(
    p_property_id, p_room_type_id, p_check_in, p_check_out
  );

  if coalesce(v_available, 0) < 1 then
    raise exception 'no_availability' using errcode = 'check_violation';
  end if;

  -- Server-side pricing. A client-supplied total is only accepted when it is
  -- at least the computed floor, so a tampered payload cannot underpay.
  v_total := greatest(coalesce(p_total_cents, 0), v_base_rate * v_nights);

  insert into public.guests (organisation_id, user_id, full_name, email, phone)
  values (v_org_id, auth.uid(), p_guest_name, p_guest_email, p_guest_phone)
  returning id into v_guest_id;

  -- Avoid depending on pgcrypto's extension schema. Supabase keeps extensions
  -- outside `public`, while this function intentionally has an empty search_path.
  v_reference := 'VEL-' || upper(substr(md5(
    clock_timestamp()::text || random()::text || p_guest_email || p_room_type_id::text
  ), 1, 8));

  insert into public.reservations (
    organisation_id, property_id, room_type_id, guest_id, booked_by_user_id,
    reference, check_in, check_out, adults, children,
    base_rate_cents, total_amount_cents,
    booking_status, payment_status, source, special_requests
  )
  values (
    v_org_id, p_property_id, p_room_type_id, v_guest_id, auth.uid(),
    v_reference, p_check_in, p_check_out, p_adults, p_children,
    v_base_rate, v_total,
    'confirmed', 'pending', p_source, p_special_requests
  )
  returning id into v_reservation;

  return v_reservation;
end;
$$;

comment on function public.create_reservation is
  'Transactional booking entry point. Validates stay rules, serialises on room type, re-checks availability and prices server-side.';

-- ---------------------------------------------------------------------
-- 7. Payment settlement
-- ---------------------------------------------------------------------

-- Recomputes a reservation's paid total and payment status from its payment
-- rows, so the status can never claim more than the ledger supports. Replacing
-- the previous behaviour, where check-out simply set the status to 'paid'.
create or replace function public.recompute_payment_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reservation uuid := coalesce(new.reservation_id, old.reservation_id);
  v_total   integer;
  v_settled integer;
begin
  select total_amount_cents into v_total
  from public.reservations where id = v_reservation;

  select coalesce(sum(p.amount_cents), 0) - coalesce((
            select sum(rf.amount_cents)
            from public.refunds rf
            join public.payments p2 on p2.id = rf.payment_id
            where p2.reservation_id = v_reservation
              and rf.processed_at is not null
          ), 0)
    into v_settled
  from public.payments p
  where p.reservation_id = v_reservation
    and p.status in ('paid', 'deposit_paid');

  v_settled := greatest(0, least(coalesce(v_settled, 0), coalesce(v_total, 0)));

  update public.reservations
     set amount_paid_cents = v_settled,
         payment_status = case
           when v_total is null or v_total = 0 then 'pending'
           when v_settled >= v_total then 'paid'
           when v_settled > 0 then 'deposit_paid'
           else 'pending'
         end
   where id = v_reservation;

  return null;
end;
$$;

drop trigger if exists recompute_payment_status on public.payments;
create trigger recompute_payment_status
  after insert or update or delete on public.payments
  for each row execute function public.recompute_payment_status();

commit;
