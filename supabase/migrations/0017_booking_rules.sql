-- 0017: Booking rules: stay limits, deposits, cancellation policy

begin;

-- ---------------------------------------------------------------------
-- Columns and tables
-- ---------------------------------------------------------------------
alter table public.reservations add column if not exists manage_token_hash text;
alter table public.reservations add column if not exists idempotency_key text;
create unique index if not exists reservations_manage_token_idx
  on public.reservations (manage_token_hash) where manage_token_hash is not null;
create unique index if not exists reservations_idempotency_idx
  on public.reservations (idempotency_key) where idempotency_key is not null;

-- Wrong-answer counter lives in its own table: the guest-column guard on
-- reservations would reject a counter update made for a signed-in guest.
create table if not exists public.manage_attempts (
  reservation_id uuid primary key references public.reservations(id) on delete cascade,
  failed         integer not null default 0,
  locked_until   timestamptz
);
alter table public.manage_attempts enable row level security;   -- no policy: only definer functions touch it

create table if not exists public.change_requests (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null references public.organisations(id) on delete restrict,
  reservation_id   uuid not null references public.reservations(id) on delete cascade,
  new_check_in     date not null,
  new_check_out    date not null,
  new_room_type_id uuid not null references public.room_types(id) on delete restrict,
  new_adults       smallint not null,
  new_children     smallint not null default 0,
  old_total_cents  integer not null,
  new_total_cents  integer not null,
  note             text,
  status           text not null default 'pending',
  decided_by       uuid references auth.users(id) on delete set null,
  decided_at       timestamptz,
  decision_reason  text,
  created_at       timestamptz not null default now(),
  constraint change_requests_status check (status in ('pending', 'accepted', 'declined', 'withdrawn')),
  constraint change_requests_dates check (new_check_out > new_check_in)
);
create unique index if not exists change_requests_one_pending
  on public.change_requests (reservation_id) where status = 'pending';
create index if not exists change_requests_org_idx
  on public.change_requests (organisation_id, status, created_at desc);

alter table public.change_requests enable row level security;
drop policy if exists change_requests_staff_read on public.change_requests;
create policy change_requests_staff_read on public.change_requests
  for select to authenticated
  using (public.has_org_role(organisation_id,
           array['owner','admin','manager','reception']::public.staff_role[]));
revoke all on public.manage_attempts from anon, authenticated;
revoke all on public.change_requests from anon;
revoke insert, update, delete on public.change_requests from authenticated;

-- ---------------------------------------------------------------------
-- 1. The one server price
-- ---------------------------------------------------------------------
create or replace function public.quote_stay(
  p_property_id  uuid,
  p_room_type_id uuid,
  p_check_in     date,
  p_check_out    date
)
returns table (nights integer, base_rate_cents integer, total_cents integer,
               first_night_cents integer, deposit_cents integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_base  integer;
  v_d     date;
  v_mult  numeric;
  v_night integer;
  v_total integer := 0;
  v_first integer;
begin
  if p_check_out <= p_check_in then
    raise exception 'invalid_stay' using errcode = 'check_violation';
  end if;

  select rt.base_rate_cents into v_base
  from public.room_types rt
  where rt.id = p_room_type_id and rt.property_id = p_property_id and rt.is_active;
  if v_base is null then
    raise exception 'unknown_room_type' using errcode = 'foreign_key_violation';
  end if;

  for v_d in select g::date from generate_series(p_check_in, p_check_out - 1, interval '1 day') g loop
    select coalesce(max(sr.multiplier), 1) into v_mult
    from public.seasonal_rates sr
    where sr.property_id = p_property_id
      and (sr.room_type_id is null or sr.room_type_id = p_room_type_id)
      and sr.period @> v_d;

    v_night := v_base;
    if v_mult > 1 then v_night := v_night + round(v_base * (v_mult - 1))::integer; end if;
    if extract(dow from v_d) in (5, 6) then v_night := v_night + round(v_base * 0.15)::integer; end if;

    if v_first is null then v_first := v_night; end if;
    v_total := v_total + v_night;
  end loop;

  return query select (p_check_out - p_check_in), v_base, v_total, v_first, least(v_total, v_first);
end;
$$;
revoke all on function public.quote_stay(uuid, uuid, date, date) from public;
grant execute on function public.quote_stay(uuid, uuid, date, date) to anon, authenticated;

-- ---------------------------------------------------------------------
-- create_reservation: server price, extras, idempotency, token hash.
-- The old 12-argument signature is dropped; the new one keeps the same names
-- and defaults, so existing callers keep working.
-- ---------------------------------------------------------------------
drop function if exists public.create_reservation(
  uuid, uuid, date, date, smallint, smallint, text, text, text, integer,
  public.booking_source, text);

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
  p_special_requests text default null,
  p_extras_cents  integer default 0,
  p_idempotency_key text default null,
  p_manage_token_hash text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org_id      uuid;
  v_min_stay    smallint;
  v_max_stay    smallint;
  v_nights      integer;
  v_total       integer;
  v_room_price  integer;
  v_base_rate   integer;
  v_available   integer;
  v_guest_id    uuid;
  v_reservation uuid;
  v_reference   text;
  v_tz          text;
  v_today       date;
  v_unpaid      integer;
  v_is_staff    boolean;
  c_max_days_ahead constant integer := 365;
  c_max_unpaid     constant integer := 2;
begin
  if p_check_out <= p_check_in then
    raise exception 'invalid_stay' using errcode = 'check_violation';
  end if;
  if coalesce(p_extras_cents, 0) < 0 then
    raise exception 'invalid_extras' using errcode = 'check_violation';
  end if;

  -- a repeated request with the same key returns the booking already made.
  if p_idempotency_key is not null then
    perform pg_advisory_xact_lock(hashtextextended('idem:' || p_idempotency_key, 0));
    select r.id into v_reservation from public.reservations r where r.idempotency_key = p_idempotency_key;
    if found then return v_reservation; end if;
  end if;

  v_nights := p_check_out - p_check_in;

  select pr.organisation_id, rt.min_stay_nights, rt.max_stay_nights, pr.time_zone
    into v_org_id, v_min_stay, v_max_stay, v_tz
  from public.room_types rt
  join public.properties pr on pr.id = rt.property_id
  where rt.id = p_room_type_id and rt.property_id = p_property_id and rt.is_active and pr.is_active;

  if v_org_id is null then
    raise exception 'unknown_room_type' using errcode = 'foreign_key_violation';
  end if;

  v_is_staff := public.is_staff_of(v_org_id);
  if p_source <> 'direct_website' and not v_is_staff then
    raise exception 'source_not_allowed' using errcode = 'insufficient_privilege';
  end if;

  if not v_is_staff then
    v_today := (now() at time zone v_tz)::date;
    if p_check_in < v_today then
      raise exception 'check_in_in_past' using errcode = 'check_violation';
    end if;
    if p_check_in > v_today + c_max_days_ahead then
      raise exception 'too_far_ahead' using errcode = 'check_violation';
    end if;

    perform pg_advisory_xact_lock(hashtextextended('unpaid:' || lower(p_guest_email), 0));
    select count(*) into v_unpaid
    from public.reservations r
    join public.guests g on g.id = r.guest_id
    where r.organisation_id = v_org_id
      and r.booking_status in ('pending', 'confirmed')
      and r.payment_status = 'pending'
      and r.check_out >= v_today
      and (lower(g.email) = lower(p_guest_email)
           or (auth.uid() is not null and r.booked_by_user_id = auth.uid()));
    if v_unpaid >= c_max_unpaid then
      raise exception 'too_many_unpaid' using errcode = 'check_violation';
    end if;
  end if;

  if v_nights < v_min_stay then
    raise exception 'below_min_stay' using errcode = 'check_violation';
  end if;
  if v_max_stay is not null and v_nights > v_max_stay then
    raise exception 'above_max_stay' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_room_type_id::text, 0));
  v_available := public.available_unit_count(p_property_id, p_room_type_id, p_check_in, p_check_out);
  if coalesce(v_available, 0) < 1 then
    raise exception 'no_availability' using errcode = 'check_violation';
  end if;

  -- one price, worked out here. A client total is only a check.
  select q.total_cents, q.base_rate_cents into v_room_price, v_base_rate
  from public.quote_stay(p_property_id, p_room_type_id, p_check_in, p_check_out) q;
  v_total := v_room_price + coalesce(p_extras_cents, 0);
  if p_total_cents is not null and abs(p_total_cents - v_total) > 100 then
    raise exception 'price_changed:%', v_total using errcode = 'check_violation';
  end if;

  insert into public.guests (organisation_id, user_id, full_name, email, phone)
  values (v_org_id, auth.uid(), p_guest_name, p_guest_email, p_guest_phone)
  returning id into v_guest_id;

  v_reference := 'VEL-' || upper(substr(md5(
    clock_timestamp()::text || random()::text || p_guest_email || p_room_type_id::text), 1, 8));

  insert into public.reservations (
    organisation_id, property_id, room_type_id, guest_id, booked_by_user_id,
    reference, check_in, check_out, adults, children,
    base_rate_cents, total_amount_cents,
    booking_status, payment_status, source, special_requests,
    idempotency_key, manage_token_hash
  )
  values (
    v_org_id, p_property_id, p_room_type_id, v_guest_id, auth.uid(),
    v_reference, p_check_in, p_check_out, p_adults, p_children,
    v_base_rate, v_total,
    'confirmed', 'pending', p_source, p_special_requests,
    p_idempotency_key, p_manage_token_hash
  )
  returning id into v_reservation;

  return v_reservation;
end;
$$;

revoke all on function public.create_reservation(
  uuid, uuid, date, date, smallint, smallint, text, text, text, integer,
  public.booking_source, text, integer, text, text) from public;
grant execute on function public.create_reservation(
  uuid, uuid, date, date, smallint, smallint, text, text, text, integer,
  public.booking_source, text, integer, text, text) to anon, authenticated;

-- The booking call the website uses: returns what a visitor needs, once.
create or replace function public.create_booking(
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
  p_special_requests text default null,
  p_extras_cents  integer default 0,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_id    uuid;
  v_row   record;
  v_dep   integer;
begin
  v_id := public.create_reservation(
    p_property_id, p_room_type_id, p_check_in, p_check_out, p_adults, p_children,
    p_guest_name, p_guest_email, p_guest_phone, p_total_cents, 'direct_website', p_special_requests,
    p_extras_cents, p_idempotency_key,
    encode(sha256(convert_to(v_token, 'utf8')), 'hex'));

  select r.id, r.reference, r.total_amount_cents, r.manage_token_hash,
         encode(sha256(convert_to(v_token, 'utf8')), 'hex') as mine
    into v_row from public.reservations r where r.id = v_id;

  select q.deposit_cents into v_dep
  from public.quote_stay(p_property_id, p_room_type_id, p_check_in, p_check_out) q;

  -- A repeat of an earlier request finds the old booking, whose token we cannot show again.
  return jsonb_build_object(
    'id', v_row.id,
    'reference', v_row.reference,
    'total_cents', v_row.total_amount_cents,
    'deposit_cents', least(v_row.total_amount_cents, v_dep),
    'manage_token', case when v_row.manage_token_hash = v_row.mine then v_token else null end,
    'duplicate', v_row.manage_token_hash is distinct from v_row.mine);
end;
$$;
revoke all on function public.create_booking(uuid, uuid, date, date, smallint, smallint, text, text, text, integer, text, integer, text) from public;
grant execute on function public.create_booking(uuid, uuid, date, date, smallint, smallint, text, text, text, integer, text, integer, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Cancellation rule, one place: free until check-in time minus 48 h,
-- on the hotel's own clock; after that, one night.
-- ---------------------------------------------------------------------
create or replace function public.cancel_deadline(p_reservation uuid)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select ((r.check_in + pr.check_in_time) at time zone pr.time_zone) - interval '48 hours'
  from public.reservations r join public.properties pr on pr.id = r.property_id
  where r.id = p_reservation;
$$;

create or replace function public.guest_cancel_fee(p_reservation uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case when now() > public.cancel_deadline(p_reservation)
              then least(r.base_rate_cents, r.total_amount_cents) else 0 end
  from public.reservations r where r.id = p_reservation;
$$;
revoke all on function public.cancel_deadline(uuid), public.guest_cancel_fee(uuid) from public, anon, authenticated;

-- A signed-in guest's own cancel now carries the policy fee (CS-19).
create or replace function public.cancel_reservation(
  p_reservation uuid,
  p_fee_cents   integer default 0,
  p_refund      boolean default false,
  p_reason      text    default null
)
returns table (due_cents integer, paid_cents integer, balance_cents integer, refund_due_cents integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org     uuid;
  v_status  public.booking_status;
  v_total   integer;
  v_paid    integer;
  v_ref     text;
  v_owner   uuid;
  v_staff   boolean;
  v_manager boolean;
begin
  select organisation_id, booking_status, total_amount_cents, amount_paid_cents, reference, booked_by_user_id
    into v_org, v_status, v_total, v_paid, v_ref, v_owner
  from public.reservations where id = p_reservation for update;
  if not found then
    raise exception 'reservation_not_found' using errcode = 'P0002';
  end if;

  v_manager := public.has_org_role(v_org, array['owner','admin','manager']::public.staff_role[]);
  v_staff := v_manager or public.has_org_role(v_org, array['reception']::public.staff_role[]);

  if not v_staff and not (v_owner is not null and v_owner = auth.uid()) then
    raise exception 'You do not have permission to cancel this booking.' using errcode = '42501';
  end if;
  if v_status in ('cancelled', 'no_show') then
    raise exception 'already_cancelled' using errcode = '22023';
  end if;
  if v_status in ('checked_out', 'checked_in') and not v_staff then
    raise exception 'Please contact the hotel to change a stay that has started.' using errcode = '42501';
  end if;
  if v_status = 'checked_out' then
    raise exception 'A completed stay cannot be cancelled.' using errcode = '22023';
  end if;

  if v_staff and not v_manager then
    if coalesce(btrim(p_reason), '') = '' then
      raise exception 'reason_required' using errcode = '22023';
    end if;
    if v_status = 'checked_in' or v_paid > 0
       or coalesce(p_fee_cents, 0) > 0 or coalesce(p_refund, false) then
      raise exception 'Front desk can cancel only a booking with no money taken and not checked in. Ask a manager.'
        using errcode = '42501';
    end if;
  end if;

  update public.reservations
     set booking_status = 'cancelled', cancelled_at = now()
   where id = p_reservation;

  if v_staff then
    perform public.apply_cancellation_money(p_reservation, v_org, v_ref, v_total,
              coalesce(p_fee_cents, 0), coalesce(p_refund, false), p_reason);
  else
    -- Guest: the fee is the policy's, never the caller's. The refund is queued for a manager.
    perform public.apply_cancellation_money(p_reservation, v_org, v_ref, v_total,
              public.guest_cancel_fee(p_reservation), false, coalesce(p_reason, 'Cancelled by guest'));
  end if;

  return query select f.due_cents, f.paid_cents, f.balance_cents, f.refund_due_cents
               from public.folio(p_reservation) f;
end;
$$;
revoke all on function public.cancel_reservation(uuid, integer, boolean, text) from public, anon;
grant execute on function public.cancel_reservation(uuid, integer, boolean, text) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Manage a booking by link
-- ---------------------------------------------------------------------

-- Returns the reservation id, or an error word. It never raises on a wrong
-- answer, because a raise would roll back the attempt counter.
create or replace function public.manage_resolve(p_token text, p_last_name text, p_check_in date)
returns table (reservation_id uuid, error text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id    uuid;
  v_in    date;
  v_name  text;
  v_att   public.manage_attempts%rowtype;
  v_typed text := lower(btrim(coalesce(p_last_name, '')));
  v_full  text;
begin
  select r.id, r.check_in, g.full_name into v_id, v_in, v_name
  from public.reservations r left join public.guests g on g.id = r.guest_id
  where r.manage_token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'utf8')), 'hex');
  if v_id is null then
    return query select null::uuid, 'booking_not_found'::text;
    return;
  end if;

  insert into public.manage_attempts (reservation_id) values (v_id) on conflict do nothing;
  select * into v_att from public.manage_attempts where manage_attempts.reservation_id = v_id for update;
  if v_att.locked_until is not null and v_att.locked_until > now() then
    return query select null::uuid, 'too_many_attempts'::text;
    return;
  end if;

  v_full := lower(btrim(coalesce(v_name, '')));
  if length(v_typed) >= 2 and p_check_in = v_in and (v_full = v_typed or v_full like '% ' || v_typed) then
    update public.manage_attempts set failed = 0, locked_until = null where manage_attempts.reservation_id = v_id;
    return query select v_id, null::text;
    return;
  end if;

  update public.manage_attempts
     set failed = case when failed + 1 >= 5 then 0 else failed + 1 end,
         locked_until = case when failed + 1 >= 5 then now() + interval '15 minutes' else null end
   where manage_attempts.reservation_id = v_id;
  return query select null::uuid, 'details_dont_match'::text;
end;
$$;
revoke all on function public.manage_resolve(text, text, date) from public, anon, authenticated;

create or replace function public.manage_booking_json(p_reservation uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'reference', r.reference,
    'status', r.booking_status,
    'payment_status', r.payment_status,
    'source', r.source,
    'check_in', r.check_in, 'check_out', r.check_out, 'nights', r.nights,
    'adults', r.adults, 'children', r.children,
    'room_type_id', r.room_type_id, 'room_type_name', rt.name,
    'property_id', r.property_id, 'property_name', pr.name, 'time_zone', pr.time_zone,
    'check_in_time', to_char(pr.check_in_time, 'HH24:MI'),
    'total_cents', r.total_amount_cents, 'paid_cents', r.amount_paid_cents,
    'special_requests', r.special_requests,
    'guest_name', g.full_name, 'guest_email', g.email, 'guest_phone', g.phone,
    'cancel_deadline', public.cancel_deadline(r.id),
    'late', now() > public.cancel_deadline(r.id),
    'fee_if_cancelled_cents', public.guest_cancel_fee(r.id),
    'cancellation_fee_cents', r.cancellation_fee_cents,
    'can_cancel', r.booking_status in ('pending', 'confirmed'),
    'can_change', r.booking_status in ('pending', 'confirmed') and r.source = 'direct_website'
                  and now() <= public.cancel_deadline(r.id)
                  and not exists (select 1 from public.change_requests c where c.reservation_id = r.id and c.status = 'pending'),
    'pending_change', (select to_jsonb(c) - 'organisation_id' - 'decided_by'
                       from public.change_requests c where c.reservation_id = r.id and c.status = 'pending'),
    'last_change', (select jsonb_build_object('status', c.status, 'reason', c.decision_reason, 'decided_at', c.decided_at)
                    from public.change_requests c where c.reservation_id = r.id and c.status in ('accepted', 'declined')
                    order by c.decided_at desc nulls last limit 1)
  )
  from public.reservations r
  join public.properties pr on pr.id = r.property_id
  join public.room_types rt on rt.id = r.room_type_id
  left join public.guests g on g.id = r.guest_id
  where r.id = p_reservation;
$$;
revoke all on function public.manage_booking_json(uuid) from public, anon, authenticated;

create or replace function public.manage_get(p_token text, p_last_name text, p_check_in date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid; v_err text;
begin
  select m.reservation_id, m.error into v_id, v_err from public.manage_resolve(p_token, p_last_name, p_check_in) m;
  if v_err is not null then return jsonb_build_object('ok', false, 'error', v_err); end if;
  return jsonb_build_object('ok', true, 'booking', public.manage_booking_json(v_id));
end;
$$;

-- the guest changes contacts and requests only.
create or replace function public.manage_update(
  p_token text, p_last_name text, p_check_in date,
  p_phone text, p_email text, p_special_requests text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid; v_err text; v_status public.booking_status; v_guest uuid;
begin
  select m.reservation_id, m.error into v_id, v_err from public.manage_resolve(p_token, p_last_name, p_check_in) m;
  if v_err is not null then return jsonb_build_object('ok', false, 'error', v_err); end if;

  select booking_status, guest_id into v_status, v_guest from public.reservations where id = v_id for update;
  if v_status in ('cancelled', 'no_show', 'checked_out') then
    raise exception 'not_editable' using errcode = '22023';
  end if;
  if p_email is not null and p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid_email' using errcode = '22023';
  end if;

  update public.guests
     set phone = coalesce(nullif(btrim(p_phone), ''), phone),
         email = coalesce(nullif(btrim(p_email), ''), email)
   where id = v_guest;
  update public.reservations set special_requests = nullif(btrim(p_special_requests), '') where id = v_id;
  return jsonb_build_object('ok', true, 'booking', public.manage_booking_json(v_id));
end;
$$;

create or replace function public.manage_cancel(p_token text, p_last_name text, p_check_in date, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid; v_err text; v_org uuid; v_status public.booking_status;
  v_total integer; v_ref text; v_fee integer;
begin
  select m.reservation_id, m.error into v_id, v_err from public.manage_resolve(p_token, p_last_name, p_check_in) m;
  if v_err is not null then return jsonb_build_object('ok', false, 'error', v_err); end if;

  select organisation_id, booking_status, total_amount_cents, reference
    into v_org, v_status, v_total, v_ref
  from public.reservations where id = v_id for update;
  if v_status in ('cancelled', 'no_show') then raise exception 'already_cancelled' using errcode = '22023'; end if;
  if v_status <> 'pending' and v_status <> 'confirmed' then
    raise exception 'Please contact the hotel to change a stay that has started.' using errcode = '42501';
  end if;

  v_fee := public.guest_cancel_fee(v_id);
  update public.reservations set booking_status = 'cancelled', cancelled_at = now() where id = v_id;
  perform public.apply_cancellation_money(v_id, v_org, v_ref, v_total, v_fee, false,
            coalesce(nullif(btrim(p_reason), ''), 'Cancelled by guest'));
  update public.change_requests set status = 'withdrawn' where reservation_id = v_id and status = 'pending';
  return jsonb_build_object('ok', true, 'fee_cents', v_fee, 'booking', public.manage_booking_json(v_id));
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Change requests
-- ---------------------------------------------------------------------
create or replace function public.manage_request_change(
  p_token text, p_last_name text, p_check_in date,
  p_new_check_in date, p_new_check_out date, p_new_room_type_id uuid,
  p_adults smallint, p_children smallint, p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid; v_err text;
  v_r public.reservations%rowtype;
  v_min smallint; v_max smallint; v_n integer; v_avail integer; v_new integer; v_req uuid;
begin
  select m.reservation_id, m.error into v_id, v_err from public.manage_resolve(p_token, p_last_name, p_check_in) m;
  if v_err is not null then return jsonb_build_object('ok', false, 'error', v_err); end if;

  select * into v_r from public.reservations where id = v_id for update;
  -- F3 3a / 4b: not after arrival, not inside the late-cancel window, not another site's booking.
  if v_r.booking_status not in ('pending', 'confirmed') or v_r.source <> 'direct_website'
     or now() > public.cancel_deadline(v_id) then
    raise exception 'change_not_offered' using errcode = '22023';
  end if;
  if exists (select 1 from public.change_requests where reservation_id = v_id and status = 'pending') then
    raise exception 'change_already_pending' using errcode = '22023';
  end if;
  if p_new_check_out <= p_new_check_in then raise exception 'invalid_stay' using errcode = 'check_violation'; end if;
  if p_adults < 1 or p_children < 0 then raise exception 'invalid_guests' using errcode = 'check_violation'; end if;

  select rt.min_stay_nights, rt.max_stay_nights into v_min, v_max
  from public.room_types rt
  where rt.id = p_new_room_type_id and rt.property_id = v_r.property_id and rt.is_active;
  if not found then raise exception 'unknown_room_type' using errcode = 'foreign_key_violation'; end if;
  v_n := p_new_check_out - p_new_check_in;
  if v_n < v_min then raise exception 'below_min_stay' using errcode = 'check_violation'; end if;
  if v_max is not null and v_n > v_max then raise exception 'above_max_stay' using errcode = 'check_violation'; end if;
  if p_new_check_in < (now() at time zone (select time_zone from public.properties where id = v_r.property_id))::date then
    raise exception 'check_in_in_past' using errcode = 'check_violation';
  end if;

  -- Availability: this booking's own place does not count against it.
  v_avail := public.available_unit_count(v_r.property_id, p_new_room_type_id, p_new_check_in, p_new_check_out);
  if p_new_room_type_id = v_r.room_type_id and daterange(v_r.check_in, v_r.check_out) && daterange(p_new_check_in, p_new_check_out) then
    v_avail := v_avail + 1;
  end if;
  if v_avail < 1 then raise exception 'no_availability' using errcode = 'check_violation'; end if;

  select q.total_cents into v_new
  from public.quote_stay(v_r.property_id, p_new_room_type_id, p_new_check_in, p_new_check_out) q;

  insert into public.change_requests (organisation_id, reservation_id, new_check_in, new_check_out,
      new_room_type_id, new_adults, new_children, old_total_cents, new_total_cents, note)
  values (v_r.organisation_id, v_id, p_new_check_in, p_new_check_out, p_new_room_type_id,
      p_adults, p_children, v_r.total_amount_cents, v_new, nullif(btrim(p_note), ''))
  returning id into v_req;

  -- Tell the people who decide (a failure here must not lose the request).
  begin
    insert into public.notifications (user_id, title, body, category, reservation_id, property_id)
    select sm.user_id, 'Change requested for ' || v_r.reference,
           'The guest asks to move to ' || p_new_check_in || ' - ' || p_new_check_out || '. New total $' ||
             to_char(v_new / 100.0, 'FM999990.00') || '.',
           'change_request', v_id, v_r.property_id
    from public.staff_memberships sm
    where sm.organisation_id = v_r.organisation_id and sm.is_active and sm.role in ('owner', 'admin', 'manager');
  exception when others then
    raise warning 'change request notification skipped: %', sqlerrm;
  end;

  return jsonb_build_object('ok', true, 'request_id', v_req, 'old_total_cents', v_r.total_amount_cents,
                            'new_total_cents', v_new, 'booking', public.manage_booking_json(v_id));
end;
$$;

create or replace function public.manage_withdraw_change(p_token text, p_last_name text, p_check_in date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid; v_err text;
begin
  select m.reservation_id, m.error into v_id, v_err from public.manage_resolve(p_token, p_last_name, p_check_in) m;
  if v_err is not null then return jsonb_build_object('ok', false, 'error', v_err); end if;
  update public.change_requests set status = 'withdrawn' where reservation_id = v_id and status = 'pending';
  return jsonb_build_object('ok', true, 'booking', public.manage_booking_json(v_id));
end;
$$;

-- A manager or owner accepts or declines. Accepting re-checks and re-prices.
-- Front desk may read the queue but not decide: it changes the price.
create or replace function public.decide_change(p_request uuid, p_accept boolean, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.change_requests%rowtype;
  v_r public.reservations%rowtype;
  v_avail integer; v_quote record; v_min smallint; v_max smallint; v_n integer;
begin
  select * into c from public.change_requests where id = p_request for update;
  if not found then raise exception 'request_not_found' using errcode = 'P0002'; end if;
  if not public.has_org_role(c.organisation_id, array['owner','admin','manager']::public.staff_role[]) then
    raise exception 'Only a manager or owner can decide a change request.' using errcode = '42501';
  end if;
  if c.status <> 'pending' then raise exception 'request_not_pending' using errcode = '22023'; end if;

  if not p_accept then
    if coalesce(btrim(p_reason), '') = '' then raise exception 'reason_required' using errcode = '22023'; end if;
    update public.change_requests
       set status = 'declined', decided_by = auth.uid(), decided_at = now(), decision_reason = btrim(p_reason)
     where id = p_request;
    return jsonb_build_object('ok', true, 'status', 'declined');
  end if;

  select * into v_r from public.reservations where id = c.reservation_id for update;
  if v_r.booking_status not in ('pending', 'confirmed') then
    raise exception 'change_not_offered' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(c.new_room_type_id::text, 0));
  select rt.min_stay_nights, rt.max_stay_nights into v_min, v_max from public.room_types rt where rt.id = c.new_room_type_id;
  v_n := c.new_check_out - c.new_check_in;
  if v_n < v_min then raise exception 'below_min_stay' using errcode = 'check_violation'; end if;
  if v_max is not null and v_n > v_max then raise exception 'above_max_stay' using errcode = 'check_violation'; end if;

  v_avail := public.available_unit_count(v_r.property_id, c.new_room_type_id, c.new_check_in, c.new_check_out);
  if c.new_room_type_id = v_r.room_type_id and daterange(v_r.check_in, v_r.check_out) && daterange(c.new_check_in, c.new_check_out) then
    v_avail := v_avail + 1;
  end if;
  if v_avail < 1 then raise exception 'no_availability' using errcode = 'check_violation'; end if;

  select * into v_quote from public.quote_stay(v_r.property_id, c.new_room_type_id, c.new_check_in, c.new_check_out);

  -- The room is chosen again before check-in. Extras paid on top of the room price are kept.
  update public.reservations
     set room_type_id = c.new_room_type_id, check_in = c.new_check_in, check_out = c.new_check_out,
         adults = c.new_adults, children = c.new_children, room_unit_id = null,
         base_rate_cents = v_quote.base_rate_cents,
         total_amount_cents = v_quote.total_cents
   where id = c.reservation_id;
  perform public.recompute_folio(c.reservation_id);

  update public.change_requests
     set status = 'accepted', decided_by = auth.uid(), decided_at = now(), decision_reason = nullif(btrim(p_reason), ''),
         new_total_cents = v_quote.total_cents
   where id = p_request;
  return jsonb_build_object('ok', true, 'status', 'accepted', 'new_total_cents', v_quote.total_cents);
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Room assignment
-- ---------------------------------------------------------------------
create or replace function public.assign_room(p_reservation uuid, p_unit uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_r public.reservations%rowtype;
  v_u public.room_units%rowtype;
begin
  select * into v_r from public.reservations where id = p_reservation for update;
  if not found then raise exception 'reservation_not_found' using errcode = 'P0002'; end if;
  if not public.has_org_role(v_r.organisation_id, array['owner','admin','manager','reception']::public.staff_role[]) then
    raise exception 'You do not have permission to assign a room.' using errcode = '42501';
  end if;
  if v_r.booking_status not in ('pending', 'confirmed') then
    raise exception 'room_not_assignable' using errcode = '22023';
  end if;

  select * into v_u from public.room_units where id = p_unit;
  if not found or v_u.property_id <> v_r.property_id then
    raise exception 'unknown_room' using errcode = 'foreign_key_violation';
  end if;
  if v_u.room_type_id <> v_r.room_type_id then
    raise exception 'wrong_room_type' using errcode = '22023';
  end if;
  if v_u.status = 'out_of_service' then
    raise exception 'room_out_of_service' using errcode = '22023';
  end if;
  if exists (select 1 from public.maintenance_blocks mb
             where mb.room_unit_id = p_unit and mb.period && daterange(v_r.check_in, v_r.check_out)) then
    raise exception 'room_blocked' using errcode = '22023';
  end if;
  -- A clash with another stay is caught by the exclusion constraint (23P01).
  update public.reservations set room_unit_id = p_unit where id = p_reservation;
end;
$$;

create or replace function public.unassign_room(p_reservation uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_r public.reservations%rowtype;
begin
  select * into v_r from public.reservations where id = p_reservation for update;
  if not found then raise exception 'reservation_not_found' using errcode = 'P0002'; end if;
  if not public.has_org_role(v_r.organisation_id, array['owner','admin','manager','reception']::public.staff_role[]) then
    raise exception 'You do not have permission to assign a room.' using errcode = '42501';
  end if;
  if v_r.booking_status not in ('pending', 'confirmed') then
    raise exception 'room_not_assignable' using errcode = '22023';
  end if;
  update public.reservations set room_unit_id = null where id = p_reservation;
end;
$$;

-- ---------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------
revoke all on function
  public.manage_get(text, text, date),
  public.manage_update(text, text, date, text, text, text),
  public.manage_cancel(text, text, date, text),
  public.manage_request_change(text, text, date, date, date, uuid, smallint, smallint, text),
  public.manage_withdraw_change(text, text, date),
  public.decide_change(uuid, boolean, text),
  public.assign_room(uuid, uuid),
  public.unassign_room(uuid) from public;
grant execute on function
  public.manage_get(text, text, date),
  public.manage_update(text, text, date, text, text, text),
  public.manage_cancel(text, text, date, text),
  public.manage_request_change(text, text, date, date, date, uuid, smallint, smallint, text),
  public.manage_withdraw_change(text, text, date) to anon, authenticated;
grant execute on function
  public.decide_change(uuid, boolean, text),
  public.assign_room(uuid, uuid),
  public.unassign_room(uuid) to authenticated;

commit;
