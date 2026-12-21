-- 0021: Deposit expiry, extras price list, fee waivers

begin;

-- ---------------------------------------------------------------------
-- 1. Why a booking was cancelled (so "expired" can be told apart)
-- ---------------------------------------------------------------------
alter table public.reservations add column if not exists cancel_reason text;

-- ---------------------------------------------------------------------
-- 2. Deposit expiry. An online booking with no money by its
--    deadline is cancelled and the room is freed. The deadline is 24 h after
--    booking, or 48 h before arrival if that comes first, but never sooner
--    than 2 h after booking. Desk bookings are not touched: the desk chases them.
--    (A new enum value `expired` would have meant changing every availability rule
--    that lists the cancelled states; the reason column keeps that to one place.)
-- ---------------------------------------------------------------------
create or replace function public.expire_unpaid_bookings()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
  v_n   integer := 0;
begin
  for v_row in
    select r.id, r.organisation_id, r.reference
    from public.reservations r
    join public.properties pr on pr.id = r.property_id
    where r.source = 'direct_website'
      and r.booking_status in ('pending', 'confirmed')
      and r.payment_status = 'pending'
      and r.amount_paid_cents = 0
      and r.total_amount_cents > 0
      and now() >= greatest(
            r.created_at + interval '2 hours',
            least(r.created_at + interval '24 hours',
                  ((r.check_in + pr.check_in_time) at time zone pr.time_zone) - interval '48 hours'))
    order by r.created_at
    for update of r skip locked
  loop
    update public.reservations
       set booking_status = 'cancelled', cancelled_at = now(), cancel_reason = 'expired_no_deposit'
     where id = v_row.id;
    perform public.recompute_folio(v_row.id);
    insert into public.audit_logs (organisation_id, actor_user_id, action, entity_type, entity_id, after_state)
    values (v_row.organisation_id, null, 'booking.expired', 'reservation', v_row.id::text,
            jsonb_build_object('reference', v_row.reference, 'reason', 'no deposit by the deadline'));
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;
revoke all on function public.expire_unpaid_bookings() from public, anon, authenticated;

-- The background job. Skipped quietly where pg_cron is not available (local tests).
do $cron$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.unschedule(jobid) from cron.job where jobname in ('hotel-expire-unpaid', 'hotel-purge-holds');
    perform cron.schedule('hotel-expire-unpaid', '*/10 * * * *', 'select public.expire_unpaid_bookings()');
    perform cron.schedule('hotel-purge-holds', '17 3 * * *', 'select public.purge_expired_holds()');
  else
    raise notice 'pg_cron not available: schedule public.expire_unpaid_bookings() every 10 minutes by hand';
  end if;
exception when others then
  raise notice 'could not schedule the expiry job (%): schedule it by hand', sqlerrm;
end
$cron$;

-- ---------------------------------------------------------------------
-- 3. Server price list for optional extras
-- ---------------------------------------------------------------------
create table if not exists public.extras (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  code            text not null,
  name            text not null,
  description     text,
  cost_cents      integer not null,
  per_person      boolean not null default false,
  per_night       boolean not null default false,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  constraint extras_cost check (cost_cents >= 0),
  constraint extras_code check (code ~ '^[a-z0-9_]{1,40}$'),
  constraint extras_unique_code unique (organisation_id, code)
);
alter table public.extras enable row level security;

drop policy if exists extras_read on public.extras;
create policy extras_read on public.extras for select to authenticated using (public.is_staff_of(organisation_id));
drop policy if exists extras_write on public.extras;
create policy extras_write on public.extras for all to authenticated
  using (public.has_org_role(organisation_id, array['owner','admin','manager']::public.staff_role[]))
  with check (public.has_org_role(organisation_id, array['owner','admin','manager']::public.staff_role[]));
grant select on public.extras to authenticated;
grant insert, update, delete on public.extras to authenticated;

create or replace function public.seed_default_extras(p_org uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.extras (organisation_id, code, name, description, cost_cents, per_person, per_night) values
    (p_org, 'opt_champagne', 'Veuve Clicquot & Artisan Oyster Basket', 'Chilled Veuve Clicquot NV Champagne & 1 dozen fresh Sydney Rock oysters on arrival.', 16500, false, false),
    (p_org, 'opt_breakfast', 'Gourmet Organic Farmhouse Breakfast', 'Daily chef-cooked organic breakfast delivered to room or served at poolside terrace.', 4500, true, true),
    (p_org, 'opt_spa_pass', 'Thermal Bathhouse & Day Spa Unlimited Pass', 'Access to mineral hot tubs, sauna, cold plunge, and hydrotherapy pool.', 8500, true, false),
    (p_org, 'opt_transfer', 'Luxury Tesla Airport Transfer (Return)', 'Private chauffeur transfer to/from Ballina Byron (BNK) or Gold Coast (OOL) airport.', 19000, false, false),
    (p_org, 'opt_late_checkout', 'Guaranteed 2:00 PM Late Check-out', 'Extend stay until 2:00 PM with complimentary afternoon tea.', 9500, false, false)
  on conflict (organisation_id, code) do nothing;
$$;
revoke all on function public.seed_default_extras(uuid) from public, anon, authenticated;

select public.seed_default_extras(id) from public.organisations;

create or replace function public.seed_extras_on_org()
returns trigger language plpgsql security definer set search_path = '' as $$
begin perform public.seed_default_extras(new.id); return new; end; $$;
drop trigger if exists seed_extras_on_org on public.organisations;
create trigger seed_extras_on_org after insert on public.organisations
  for each row execute function public.seed_extras_on_org();

-- What a guest may see: the active list of the hotel they are booking, nothing else.
create or replace function public.property_extras(p_property uuid)
returns table (code text, name text, description text, cost_cents integer, per_person boolean, per_night boolean)
language sql stable security definer set search_path = '' as $$
  select e.code, e.name, e.description, e.cost_cents, e.per_person, e.per_night
  from public.extras e
  join public.properties pr on pr.organisation_id = e.organisation_id
  where pr.id = p_property and pr.is_active and e.is_active
  order by e.created_at, e.code;
$$;
revoke all on function public.property_extras(uuid) from public;
grant execute on function public.property_extras(uuid) to anon, authenticated;

-- The booking functions gain one argument, the extras the guest picked (codes).
drop function if exists public.create_booking(uuid, uuid, date, date, smallint, smallint, text, text, text, integer, text, integer, text);
drop function if exists public.create_reservation(
  uuid, uuid, date, date, smallint, smallint, text, text, text, integer,
  public.booking_source, text, integer, text, text);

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
  p_manage_token_hash text default null,
  p_extra_codes text[] default null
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
  v_extras      integer := 0;
  v_party       integer;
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
  -- extras are priced from the property's price list, never from the client.
  v_party := p_adults + p_children;
  if p_extra_codes is not null and cardinality(p_extra_codes) > 0 then
    if (select count(distinct c) from unnest(p_extra_codes) c) <> cardinality(p_extra_codes) then
      raise exception 'invalid_extras' using errcode = 'check_violation';
    end if;
    if exists (select 1 from unnest(p_extra_codes) c
               where not exists (select 1 from public.extras e
                                 where e.organisation_id = v_org_id and e.code = c and e.is_active)) then
      raise exception 'unknown_extra' using errcode = 'check_violation';
    end if;
    select coalesce(sum(e.cost_cents * (case when e.per_person then v_party else 1 end)
                                      * (case when e.per_night then v_nights else 1 end)), 0)::integer
      into v_extras
    from public.extras e
    where e.organisation_id = v_org_id and e.is_active and e.code = any (p_extra_codes);
  elsif not v_is_staff and coalesce(p_extras_cents, 0) > 0 then
    raise exception 'invalid_extras' using errcode = 'check_violation';
  elsif v_is_staff then
    v_extras := coalesce(p_extras_cents, 0);   -- the desk may add a manual charge
  end if;
  v_total := v_room_price + v_extras;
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
  public.booking_source, text, integer, text, text, text[]) from public;
grant execute on function public.create_reservation(
  uuid, uuid, date, date, smallint, smallint, text, text, text, integer,
  public.booking_source, text, integer, text, text, text[]) to anon, authenticated;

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
  p_idempotency_key text default null,
  p_extra_codes text[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_hash  text := encode(sha256(convert_to(v_token, 'utf8')), 'hex');
  v_id    uuid;
  v_row   record;
  v_dep   integer;
begin
  -- A repeat of a request that already worked is not counted again.
  if p_idempotency_key is null or not exists (select 1 from public.reservations where idempotency_key = p_idempotency_key) then
    perform public.check_booking_rate();
  end if;

  v_id := public.create_reservation(
    p_property_id, p_room_type_id, p_check_in, p_check_out, p_adults, p_children,
    p_guest_name, p_guest_email, p_guest_phone, p_total_cents, 'direct_website', p_special_requests,
    p_extras_cents, p_idempotency_key, v_hash, p_extra_codes);

  select r.id, r.reference, r.total_amount_cents, r.manage_token_hash into v_row
  from public.reservations r where r.id = v_id;

  select q.deposit_cents into v_dep
  from public.quote_stay(p_property_id, p_room_type_id, p_check_in, p_check_out) q;

  if v_row.manage_token_hash = v_hash then
    perform public.enqueue_email(v_id, 'booking_received',
      jsonb_build_object('manage_token', v_token, 'deposit_cents', least(v_row.total_amount_cents, v_dep)));
  end if;

  return jsonb_build_object(
    'id', v_row.id, 'reference', v_row.reference, 'total_cents', v_row.total_amount_cents,
    'deposit_cents', least(v_row.total_amount_cents, v_dep),
    'manage_token', case when v_row.manage_token_hash = v_hash then v_token else null end,
    'duplicate', v_row.manage_token_hash is distinct from v_hash);
end;
$$;
revoke all on function public.create_booking(uuid, uuid, date, date, smallint, smallint, text, text, text, integer, text, integer, text, text[]) from public;
grant execute on function public.create_booking(uuid, uuid, date, date, smallint, smallint, text, text, text, integer, text, integer, text, text[]) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Waive a cancellation fee (manager, admin or owner; reason required)
-- ---------------------------------------------------------------------
create or replace function public.waive_cancellation_fee(p_reservation uuid, p_reason text)
returns table (due_cents integer, paid_cents integer, balance_cents integer, refund_due_cents integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org    uuid;
  v_status public.booking_status;
  v_ref    text;
  v_fee    integer;
begin
  select organisation_id, booking_status, reference into v_org, v_status, v_ref
  from public.reservations where id = p_reservation for update;
  if not found then
    raise exception 'reservation_not_found' using errcode = 'P0002';
  end if;
  if not public.has_org_role(v_org, array['owner','admin','manager']::public.staff_role[]) then
    raise exception 'Only a manager or owner may waive a cancellation fee.' using errcode = '42501';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'reason_required' using errcode = '22023';
  end if;
  if v_status not in ('cancelled', 'no_show') then
    raise exception 'A fee can be waived only on a cancelled or no-show booking.' using errcode = '22023';
  end if;

  select coalesce(sum(amount_cents), 0) into v_fee
  from public.reservation_fees where reservation_id = p_reservation;
  if v_fee = 0 then
    raise exception 'no_fee_to_waive' using errcode = '22023';
  end if;

  delete from public.reservation_fees where reservation_id = p_reservation;
  -- The fee invoice is void: no fee is owed.
  delete from public.invoices where reservation_id = p_reservation and invoice_number like 'CX-%';
  perform public.recompute_folio(p_reservation);

  insert into public.audit_logs (organisation_id, actor_user_id, action, entity_type, entity_id, before_state, after_state)
  values (v_org, auth.uid(), 'fee.waived', 'reservation', p_reservation::text,
          jsonb_build_object('reference', v_ref, 'fee_cents', v_fee),
          jsonb_build_object('reason', btrim(p_reason)));

  return query select f.due_cents, f.paid_cents, f.balance_cents, f.refund_due_cents
               from public.folio(p_reservation) f;
end;
$$;
revoke all on function public.waive_cancellation_fee(uuid, text) from public, anon;
grant execute on function public.waive_cancellation_fee(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Staff screen: directory, properties, a second duty
-- ---------------------------------------------------------------------
-- A person may hold one more duty beside the main role (for example front desk and accounts).
alter table public.staff_memberships add column if not exists extra_role public.staff_role;
alter table public.staff_memberships drop constraint if exists staff_memberships_extra_role;
alter table public.staff_memberships add constraint staff_memberships_extra_role check (
  extra_role is null or (
    role in ('reception', 'accounts', 'housekeeping')
    and extra_role in ('reception', 'accounts', 'housekeeping')
    and extra_role <> role));

create or replace function public.has_org_role(p_org_id uuid, p_roles public.staff_role[])
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.staff_memberships sm
    join public.organisations o on o.id = sm.organisation_id
    where sm.user_id = auth.uid() and sm.organisation_id = p_org_id and sm.is_active
      and o.status = 'active' and (sm.role = any(p_roles) or sm.extra_role = any(p_roles)));
$$;

create or replace function public.staff_directory()
returns table (membership_id uuid, user_id uuid, email text, full_name text,
               role public.staff_role, extra_role public.staff_role,
               is_active boolean, is_master_owner boolean, property_ids uuid[])
language plpgsql stable security definer set search_path = ''
as $$
declare v_org uuid;
begin
  select sm.organisation_id into v_org from public.staff_memberships sm
   where sm.user_id = auth.uid() and sm.is_active and sm.role = 'owner' limit 1;
  if v_org is null then
    raise exception 'Only an owner can see the staff list.' using errcode = '42501';
  end if;
  return query
    select sm.id, sm.user_id, u.email::text,
           coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name')::text,
           sm.role, sm.extra_role, sm.is_active, sm.is_master_owner,
           coalesce((select array_agg(p.property_id order by p.property_id)
                     from public.staff_membership_properties p where p.membership_id = sm.id), '{}'::uuid[])
    from public.staff_memberships sm
    join auth.users u on u.id = sm.user_id
    where sm.organisation_id = v_org
    order by sm.is_master_owner desc, sm.role, u.email;
end;
$$;
revoke all on function public.staff_directory() from public, anon;
grant execute on function public.staff_directory() to authenticated;

-- Which properties a person works at. An empty list means every property.
create or replace function public.set_staff_properties(p_membership uuid, p_properties uuid[])
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_org uuid;
begin
  select organisation_id into v_org from public.staff_memberships where id = p_membership;
  if v_org is null then raise exception 'membership_not_found' using errcode = 'P0002'; end if;
  if not public.has_org_role(v_org, array['owner']::public.staff_role[]) then
    raise exception 'Only an owner can set a person''s properties.' using errcode = '42501';
  end if;
  if exists (select 1 from unnest(coalesce(p_properties, '{}'::uuid[])) x
             where not exists (select 1 from public.properties pr where pr.id = x and pr.organisation_id = v_org)) then
    raise exception 'unknown_property' using errcode = '22023';
  end if;
  delete from public.staff_membership_properties where membership_id = p_membership;
  insert into public.staff_membership_properties (membership_id, property_id)
    select p_membership, x from (select distinct unnest(coalesce(p_properties, '{}'::uuid[])) x) d;
end;
$$;
revoke all on function public.set_staff_properties(uuid, uuid[]) from public, anon;
grant execute on function public.set_staff_properties(uuid, uuid[]) to authenticated;

-- Change a person's main role and give them one more duty. Owners and the retired
-- admin role are not changed here (retire_admin and the master-owner rules cover those).
create or replace function public.set_staff_duties(p_membership uuid, p_role public.staff_role, p_extra public.staff_role default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_org uuid; v_old public.staff_role;
begin
  select organisation_id, role into v_org, v_old from public.staff_memberships where id = p_membership;
  if v_org is null then raise exception 'membership_not_found' using errcode = 'P0002'; end if;
  if not public.has_org_role(v_org, array['owner']::public.staff_role[]) then
    raise exception 'Only an owner can change a person''s duties.' using errcode = '42501';
  end if;
  if v_old in ('owner', 'admin') or p_role in ('owner', 'admin') then
    raise exception 'owner_and_admin_roles_have_their_own_steps' using errcode = '42501';
  end if;
  if p_extra is not null and (p_role not in ('reception', 'accounts', 'housekeeping')
       or p_extra not in ('reception', 'accounts', 'housekeeping') or p_extra = p_role) then
    raise exception 'invalid_second_duty' using errcode = '22023';
  end if;
  update public.staff_memberships set role = p_role, extra_role = p_extra where id = p_membership;
end;
$$;
revoke all on function public.set_staff_duties(uuid, public.staff_role, public.staff_role) from public, anon;
grant execute on function public.set_staff_duties(uuid, public.staff_role, public.staff_role) to authenticated;

commit;
