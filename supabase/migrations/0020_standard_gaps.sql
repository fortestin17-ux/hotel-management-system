-- 0020: Reception, housekeeping and guest-management additions

begin;

-- ---------------------------------------------------------------------
-- 1. Hub sync
-- ---------------------------------------------------------------------
alter table public.organisations add column if not exists hub_org_id text;
alter table public.organisations add column if not exists slug text;
alter table public.organisations add column if not exists status text not null default 'active';
alter table public.organisations drop constraint if exists organisations_status;
alter table public.organisations add constraint organisations_status check (status in ('active', 'suspended'));
alter table public.organisations drop constraint if exists organisations_slug_format;
alter table public.organisations add constraint organisations_slug_format
  check (slug is null or (slug ~ '^[a-z0-9]([a-z0-9-]{0,48}[a-z0-9])?$'
         and slug not in ('www', 'app', 'admin', 'api', 'mail', 'static', 'assets', 'cdn', 'auth', 'login', 'dashboard', 'support', 'help')));
create unique index if not exists organisations_hub_org_idx on public.organisations (hub_org_id) where hub_org_id is not null;
create unique index if not exists organisations_slug_idx on public.organisations (slug) where slug is not null;

create table if not exists public.hub_events (
  event_id    text primary key,
  type        text not null,
  received_at timestamptz not null default now(),
  result      text not null
);
alter table public.hub_events enable row level security;   -- no policy: service role only
revoke all on public.hub_events from anon, authenticated;

-- A suspended organisation locks out its staff everywhere RLS goes through these helpers.
create or replace function public.current_org_ids()
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select sm.organisation_id from public.staff_memberships sm
  join public.organisations o on o.id = sm.organisation_id
  where sm.user_id = auth.uid() and sm.is_active and o.status = 'active';
$$;

create or replace function public.is_staff_of(p_org_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.staff_memberships sm
    join public.organisations o on o.id = sm.organisation_id
    where sm.user_id = auth.uid() and sm.organisation_id = p_org_id and sm.is_active and o.status = 'active');
$$;

create or replace function public.has_org_role(p_org_id uuid, p_roles public.staff_role[])
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.staff_memberships sm
    join public.organisations o on o.id = sm.organisation_id
    where sm.user_id = auth.uid() and sm.organisation_id = p_org_id and sm.is_active
      and o.status = 'active' and sm.role = any(p_roles));
$$;

-- No new booking for a suspended hotel, from any path.
create or replace function public.block_suspended_booking()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.organisations o where o.id = new.organisation_id and o.status <> 'active') then
    raise exception 'org_suspended' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
drop trigger if exists block_suspended_booking on public.reservations;
create trigger block_suspended_booking before insert on public.reservations
  for each row execute function public.block_suspended_booking();

-- The signed-in staff member can see whether their organisation is suspended (for the "service ended" page).
create or replace function public.my_organisation_status(p_org uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select o.status from public.organisations o
  join public.staff_memberships sm on sm.organisation_id = o.id
  where o.id = p_org and sm.user_id = auth.uid() and sm.is_active;
$$;

create or replace function public.hub_apply_event(
  p_event_id    text,
  p_type        text,
  p_occurred_at timestamptz,
  p_hub_org_id  text,
  p_org_name    text,
  p_slug        text,
  p_owner_email text,
  p_owner_name  text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org   uuid;
  v_user  uuid;
  v_email text := lower(btrim(coalesce(p_owner_email, '')));
  v_res   jsonb;
begin
  if coalesce(btrim(p_event_id), '') = '' or coalesce(btrim(p_hub_org_id), '') = '' then
    raise exception 'invalid_event' using errcode = '22023';
  end if;
  -- Serialise two deliveries of the same event.
  perform pg_advisory_xact_lock(hashtextextended('hub:' || p_event_id, 0));
  if exists (select 1 from public.hub_events where event_id = p_event_id) then
    -- A resend. If the first delivery recorded the event but the owner's account was never made
    -- (the invite failed), say so again, so the retry can finish the job.
    select id into v_org from public.organisations where hub_org_id = p_hub_org_id;
    return jsonb_build_object('result', 'duplicate', 'organisation_id', v_org, 'owner_email', v_email,
      'need_owner_account', p_type = 'org.provisioned' and v_org is not null and v_email <> ''
        and not exists (select 1 from public.staff_memberships m where m.organisation_id = v_org and m.role = 'owner' and m.is_active));
  end if;

  if p_type = 'org.provisioned' then
    if coalesce(btrim(p_org_name), '') = '' or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      raise exception 'invalid_event' using errcode = '22023';
    end if;
    select id into v_org from public.organisations where hub_org_id = p_hub_org_id;
    if v_org is null then
      insert into public.organisations (name, hub_org_id, slug, status)
      values (btrim(p_org_name), p_hub_org_id, nullif(btrim(p_slug), ''), 'active') returning id into v_org;
    else
      update public.organisations set name = btrim(p_org_name), status = 'active', updated_at = now() where id = v_org;
    end if;
    select u.id into v_user from auth.users u where lower(u.email) = v_email limit 1;
    if v_user is not null then
      insert into public.staff_memberships (user_id, organisation_id, role, is_master_owner)
      values (v_user, v_org, 'owner', not exists (select 1 from public.staff_memberships m where m.organisation_id = v_org and m.is_master_owner))
      on conflict (user_id, organisation_id) do nothing;
    end if;
    v_res := jsonb_build_object('result', 'provisioned', 'organisation_id', v_org,
                                'owner_user_id', v_user, 'need_owner_account', v_user is null, 'owner_email', v_email);
  elsif p_type in ('org.suspended', 'org.reactivated') then
    update public.organisations
       set status = case when p_type = 'org.suspended' then 'suspended' else 'active' end, updated_at = now()
     where hub_org_id = p_hub_org_id returning id into v_org;
    if v_org is null then
      v_res := jsonb_build_object('result', 'unknown_org');
    else
      v_res := jsonb_build_object('result', case when p_type = 'org.suspended' then 'suspended' else 'reactivated' end, 'organisation_id', v_org);
    end if;
  else
    raise exception 'unknown_event_type' using errcode = '22023';
  end if;

  insert into public.hub_events (event_id, type, result) values (p_event_id, p_type, v_res ->> 'result');
  return v_res;
end;
$$;

-- After the Edge Function has created or invited the owner's account.
create or replace function public.hub_attach_owner(p_hub_org_id text, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_org uuid;
begin
  select id into v_org from public.organisations where hub_org_id = p_hub_org_id;
  if v_org is null then raise exception 'unknown_org' using errcode = 'P0002'; end if;
  insert into public.staff_memberships (user_id, organisation_id, role, is_master_owner)
  values (p_user_id, v_org, 'owner', not exists (select 1 from public.staff_memberships m where m.organisation_id = v_org and m.is_master_owner))
  on conflict (user_id, organisation_id) do nothing;
end;
$$;

revoke all on function public.hub_apply_event(text, text, timestamptz, text, text, text, text, text),
  public.hub_attach_owner(text, uuid) from public, anon, authenticated;
grant execute on function public.hub_apply_event(text, text, timestamptz, text, text, text, text, text),
  public.hub_attach_owner(text, uuid) to service_role;
revoke all on function public.my_organisation_status(uuid) from public, anon;
grant execute on function public.my_organisation_status(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Email outbox
-- ---------------------------------------------------------------------
create table if not exists public.email_outbox (
  id             bigserial primary key,
  organisation_id uuid references public.organisations(id) on delete cascade,
  reservation_id uuid references public.reservations(id) on delete cascade,
  kind           text not null,
  to_email       text not null,
  payload        jsonb not null default '{}'::jsonb,
  status         text not null default 'pending',
  attempts       integer not null default 0,
  last_error     text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  sent_at        timestamptz,
  constraint email_outbox_status check (status in ('pending', 'sending', 'sent', 'failed')),
  constraint email_outbox_kind check (kind in ('booking_received', 'booking_cancelled', 'change_decided'))
);
create index if not exists email_outbox_pending_idx on public.email_outbox (status, created_at) where status in ('pending', 'sending');
alter table public.email_outbox enable row level security;   -- no policy: service role only
revoke all on public.email_outbox from anon, authenticated;

create or replace function public.enqueue_email(p_reservation uuid, p_kind text, p_payload jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_org uuid; v_email text;
begin
  select r.organisation_id, g.email into v_org, v_email
  from public.reservations r left join public.guests g on g.id = r.guest_id where r.id = p_reservation;
  if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return; end if;
  insert into public.email_outbox (organisation_id, reservation_id, kind, to_email, payload)
  values (v_org, p_reservation, p_kind, lower(btrim(v_email)), coalesce(p_payload, '{}'::jsonb));
exception when others then
  raise warning 'enqueue_email skipped: %', sqlerrm;   -- an email must never lose a booking
end;
$$;
revoke all on function public.enqueue_email(uuid, text, jsonb) from public, anon, authenticated;

create or replace function public.email_on_cancel()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.booking_status = 'cancelled' and old.booking_status is distinct from 'cancelled' then
    perform public.enqueue_email(new.id, 'booking_cancelled');
  end if;
  return null;
end; $$;
drop trigger if exists email_on_cancel on public.reservations;
create trigger email_on_cancel after update of booking_status on public.reservations
  for each row execute function public.email_on_cancel();

create or replace function public.email_on_change_decision()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('accepted', 'declined') and old.status = 'pending' then
    perform public.enqueue_email(new.reservation_id, 'change_decided',
      jsonb_build_object('decision', new.status, 'reason', new.decision_reason));
  end if;
  return null;
end; $$;
drop trigger if exists email_on_change_decision on public.change_requests;
create trigger email_on_change_decision after update of status on public.change_requests
  for each row execute function public.email_on_change_decision();

-- Called by the send-emails function (service role): takes a batch, with everything the email needs.
create or replace function public.claim_emails(p_limit integer default 20)
returns table (id bigint, kind text, to_email text, data jsonb)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with picked as (
    select o.id from public.email_outbox o
    where o.attempts < 5
      and (o.status = 'pending' or (o.status = 'sending' and o.updated_at < now() - interval '10 minutes'))
    order by o.created_at limit greatest(1, least(coalesce(p_limit, 20), 100)) for update skip locked
  ), upd as (
    update public.email_outbox o set status = 'sending', attempts = o.attempts + 1, updated_at = now()
    from picked where o.id = picked.id returning o.*
  )
  select u.id, u.kind, u.to_email,
         u.payload || coalesce(jsonb_build_object(
           'reference', r.reference, 'status', r.booking_status, 'check_in', r.check_in, 'check_out', r.check_out,
           'total_cents', r.total_amount_cents, 'paid_cents', r.amount_paid_cents, 'fee_cents', r.cancellation_fee_cents,
           'guest_name', g.full_name, 'property_name', pr.name, 'room_type_name', rt.name,
           'time_zone', pr.time_zone, 'check_in_time', to_char(pr.check_in_time, 'HH24:MI'),
           'hotel_email', pr.email, 'hotel_phone', pr.phone,
           'cancel_deadline', public.cancel_deadline(r.id)), '{}'::jsonb)
  from upd u
  left join public.reservations r on r.id = u.reservation_id
  left join public.guests g on g.id = r.guest_id
  left join public.properties pr on pr.id = r.property_id
  left join public.room_types rt on rt.id = r.room_type_id;
end;
$$;

create or replace function public.finish_email(p_id bigint, p_ok boolean, p_error text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_ok then
    -- The one-time manage token is removed as soon as the email has left.
    update public.email_outbox set status = 'sent', sent_at = now(), updated_at = now(),
           payload = payload - 'manage_token', last_error = null where id = p_id;
  else
    update public.email_outbox set status = case when attempts >= 5 then 'failed' else 'pending' end,
           updated_at = now(), last_error = left(p_error, 500) where id = p_id;
  end if;
end;
$$;
revoke all on function public.claim_emails(integer), public.finish_email(bigint, boolean, text) from public, anon, authenticated;
grant execute on function public.claim_emails(integer), public.finish_email(bigint, boolean, text) to service_role;

-- ---------------------------------------------------------------------
-- 2 + 3. create_booking again: rate limit and the booking email.
-- ---------------------------------------------------------------------
create table if not exists public.booking_throttle (
  id bigserial primary key,
  ip text not null,
  at timestamptz not null default now()
);
create index if not exists booking_throttle_ip_idx on public.booking_throttle (ip, at);
alter table public.booking_throttle enable row level security;
revoke all on public.booking_throttle from anon, authenticated;

create or replace function public.check_booking_rate()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_max constant integer := 10;       -- bookings per client address per hour
  v_headers jsonb; v_ip text; v_n integer;
begin
  begin
    v_headers := current_setting('request.headers', true)::jsonb;
    v_ip := nullif(btrim(coalesce(
      v_headers ->> 'cf-connecting-ip', v_headers ->> 'x-real-ip',
      (select btrim(e) from regexp_split_to_table(coalesce(v_headers ->> 'x-forwarded-for', ''), ',') with ordinality as t(e, n) order by n desc limit 1))), '');
  exception when others then v_ip := null; end;
  if v_ip is null then return; end if;     -- SQL editor, tests: nothing to limit on
  if random() < 0.02 then delete from public.booking_throttle where at < now() - interval '1 day'; end if;
  select count(*) into v_n from public.booking_throttle where ip = v_ip and at > now() - interval '1 hour';
  if v_n >= c_max then raise exception 'rate_limited' using errcode = 'check_violation'; end if;
  insert into public.booking_throttle (ip) values (v_ip);
end;
$$;
revoke all on function public.check_booking_rate() from public, anon, authenticated;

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
    p_extras_cents, p_idempotency_key, v_hash);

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
revoke all on function public.create_booking(uuid, uuid, date, date, smallint, smallint, text, text, text, integer, text, integer, text) from public;
grant execute on function public.create_booking(uuid, uuid, date, date, smallint, smallint, text, text, text, integer, text, integer, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Guest-list export: owner only, always logged
-- ---------------------------------------------------------------------
create or replace function public.export_guest_list(p_property uuid)
returns table (full_name text, email text, phone text, bookings integer, first_check_in date, last_check_in date, total_spent_cents bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare v_org uuid; v_n integer;
begin
  select organisation_id into v_org from public.properties where id = p_property;
  if v_org is null or not public.has_org_role(v_org, array['owner']::public.staff_role[]) then
    raise exception 'Only an owner can export the guest list.' using errcode = '42501';
  end if;
  return query
    select min(g.full_name)::text, lower(g.email)::text, min(g.phone)::text, count(*)::integer,
           min(r.check_in), max(r.check_in), sum(r.amount_paid_cents)::bigint
    from public.reservations r join public.guests g on g.id = r.guest_id
    where r.property_id = p_property
    group by lower(g.email)
    order by max(r.check_in) desc;
  get diagnostics v_n = row_count;
  insert into public.audit_logs (organisation_id, actor_user_id, action, entity_type, entity_id, after_state)
  values (v_org, auth.uid(), 'guest_list_export', 'property', p_property::text, jsonb_build_object('rows', v_n));
end;
$$;
revoke all on function public.export_guest_list(uuid) from public, anon;
grant execute on function public.export_guest_list(uuid) to authenticated;

commit;
