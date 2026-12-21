-- 0016: Overpayment credit and end-of-day close

begin;

-- ---------------------------------------------------------------------
-- 1a. The table no longer forbids paid above total; credit is part of the ledger.
-- ---------------------------------------------------------------------
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.reservations'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%amount_paid_cents <= total_amount_cents%'
  loop
    execute format('alter table public.reservations drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.payments add column if not exists note text;

-- Paid is what the ledger holds: collected minus refunded. Above the total it is credit.
create or replace function public.recompute_folio(p_reservation uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total     integer;
  v_status    public.booking_status;
  v_collected integer;
  v_refunded  integer;
  v_fee       integer;
  v_paid      integer;
  v_pay       public.payment_status;
begin
  select total_amount_cents, booking_status into v_total, v_status
  from public.reservations where id = p_reservation;
  if not found then return; end if;

  select coalesce(sum(amount_cents), 0) into v_collected
  from public.payments
  where reservation_id = p_reservation and status in ('paid', 'deposit_paid');

  select coalesce(sum(rf.amount_cents), 0) into v_refunded
  from public.refunds rf
  join public.payments p on p.id = rf.payment_id
  where p.reservation_id = p_reservation and rf.processed_at is not null;

  select coalesce(sum(amount_cents), 0) into v_fee
  from public.reservation_fees where reservation_id = p_reservation;

  v_paid := greatest(0, v_collected - v_refunded);

  v_pay := (case
    when v_status in ('cancelled', 'no_show') then
      case
        when v_fee > 0 and v_paid >= v_fee then 'paid'
        when v_fee = 0 and v_paid = 0 and v_refunded > 0 then 'refunded'
        when v_paid > 0 then 'deposit_paid'
        else 'pending'
      end
    else
      case
        when v_total = 0 then 'pending'
        when v_paid >= v_total then 'paid'
        when v_paid > 0 then 'deposit_paid'
        else 'pending'
      end
  end)::public.payment_status;

  update public.reservations
     set amount_paid_cents = v_paid,
         cancellation_fee_cents = v_fee,
         payment_status = v_pay
   where id = p_reservation;
end;
$$;

-- ---------------------------------------------------------------------
-- 1b. record_payment: above the balance only for the owner, with a reason.
-- ---------------------------------------------------------------------
drop function if exists public.record_payment(uuid, integer, text);

create or replace function public.record_payment(
  p_reservation        uuid,
  p_amount_cents       integer,
  p_method             text    default 'card',
  p_allow_above_balance boolean default false,
  p_reason             text    default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org     uuid;
  v_balance integer;
  v_id      uuid;
  v_over    boolean;
begin
  select organisation_id into v_org
  from public.reservations where id = p_reservation for update;
  if not found then
    raise exception 'reservation_not_found' using errcode = 'P0002';
  end if;

  if not public.has_org_role(v_org,
       array['owner','admin','manager','reception']::public.staff_role[]) then
    raise exception 'You do not have permission to record a payment.' using errcode = '42501';
  end if;

  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'amount_must_be_positive' using errcode = '22023';
  end if;

  select balance_cents into v_balance from public.folio(p_reservation);
  v_over := p_amount_cents > greatest(v_balance, 0);

  if v_over then
    if not coalesce(p_allow_above_balance, false) then
      raise exception '%', case when v_balance <= 0 then 'nothing_owing' else 'exceeds_balance' end
        using errcode = '22023';
    end if;
    if not public.has_org_role(v_org, array['owner']::public.staff_role[]) then
      raise exception 'overpayment_owner_only' using errcode = '42501';
    end if;
    if coalesce(btrim(p_reason), '') = '' then
      raise exception 'reason_required' using errcode = '22023';
    end if;
  end if;

  insert into public.payments (organisation_id, reservation_id, amount_cents, method, status, received_at, note)
  values (v_org, p_reservation, p_amount_cents, coalesce(nullif(trim(p_method), ''), 'manual'), 'paid', now(),
          case when v_over then 'Above balance, owner approved: ' || btrim(p_reason) end)
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.record_payment(uuid, integer, text, boolean, text) from public, anon;
grant execute on function public.record_payment(uuid, integer, text, boolean, text) to authenticated;

-- ---------------------------------------------------------------------
-- 1c. Return money held above what is owed (overpayment credit).
-- ---------------------------------------------------------------------
create or replace function public.refund_credit(
  p_reservation  uuid,
  p_amount_cents integer default null,
  p_reason       text    default null
)
returns table (due_cents integer, paid_cents integer, balance_cents integer, refund_due_cents integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org     uuid;
  v_due     integer;
  v_left    integer;
  v_pay     record;
  v_take    integer;
begin
  select organisation_id into v_org
  from public.reservations where id = p_reservation for update;
  if not found then
    raise exception 'reservation_not_found' using errcode = 'P0002';
  end if;
  if not public.has_org_role(v_org, array['owner','admin','manager']::public.staff_role[]) then
    raise exception 'Only a manager or owner can make a refund.' using errcode = '42501';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'reason_required' using errcode = '22023';
  end if;

  select f.refund_due_cents into v_due from public.folio(p_reservation) f;
  v_due := coalesce(v_due, 0);
  if v_due <= 0 then
    raise exception 'nothing_to_refund' using errcode = '22023';
  end if;

  v_left := coalesce(p_amount_cents, v_due);
  if v_left <= 0 or v_left > v_due then
    raise exception 'exceeds_refundable' using errcode = '22023';
  end if;

  for v_pay in
    select p.id,
           p.amount_cents - coalesce((select sum(rf.amount_cents) from public.refunds rf
                                      where rf.payment_id = p.id), 0) as refundable
    from public.payments p
    where p.reservation_id = p_reservation and p.status in ('paid', 'deposit_paid')
    order by p.created_at desc
  loop
    exit when v_left <= 0;
    v_take := least(v_left, v_pay.refundable);
    continue when v_take <= 0;
    insert into public.refunds (payment_id, amount_cents, reason, processed_at, created_by)
    values (v_pay.id, v_take, btrim(p_reason), now(), auth.uid());
    v_left := v_left - v_take;
  end loop;

  return query select f.due_cents, f.paid_cents, f.balance_cents, f.refund_due_cents
               from public.folio(p_reservation) f;
end;
$$;

revoke all on function public.refund_credit(uuid, integer, text) from public, anon;
grant execute on function public.refund_credit(uuid, integer, text) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Day-end cash close
-- ---------------------------------------------------------------------
create table if not exists public.day_closes (
  id                 uuid primary key default gen_random_uuid(),
  organisation_id    uuid not null references public.organisations(id) on delete restrict,
  property_id        uuid not null references public.properties(id) on delete restrict,
  business_date      date not null,
  expected_cash_cents integer not null,
  counted_cash_cents  integer not null,
  difference_cents    integer generated always as (counted_cash_cents - expected_cash_cents) stored,
  note               text,
  closed_by          uuid references auth.users(id) on delete set null,
  closed_at          timestamptz not null default now(),
  constraint day_closes_counted_non_negative check (counted_cash_cents >= 0),
  constraint day_closes_one_per_day unique (property_id, business_date)
);

alter table public.day_closes enable row level security;
drop policy if exists day_closes_staff_read on public.day_closes;
create policy day_closes_staff_read on public.day_closes
  for select to authenticated
  using (public.has_org_role(organisation_id,
           array['owner','admin','manager']::public.staff_role[]));
revoke insert, update, delete on public.day_closes from anon, authenticated;
grant select on public.day_closes to authenticated;

-- Cash taken on a business date (hotel time zone), less cash refunded that date.
create or replace function public.day_cash_expected(p_property uuid, p_date date)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org uuid; v_tz text; v_in integer; v_out integer;
begin
  select organisation_id, time_zone into v_org, v_tz from public.properties where id = p_property;
  if not found then
    raise exception 'property_not_found' using errcode = 'P0002';
  end if;
  if not public.has_org_role(v_org, array['owner','admin','manager']::public.staff_role[]) then
    raise exception 'Only a manager or owner can view the day-end cash.' using errcode = '42501';
  end if;

  select coalesce(sum(p.amount_cents), 0) into v_in
  from public.payments p
  join public.reservations r on r.id = p.reservation_id
  where r.property_id = p_property
    and p.status in ('paid', 'deposit_paid')
    and lower(p.method) = 'cash'
    and (p.received_at at time zone v_tz)::date = p_date;

  select coalesce(sum(rf.amount_cents), 0) into v_out
  from public.refunds rf
  join public.payments p on p.id = rf.payment_id
  join public.reservations r on r.id = p.reservation_id
  where r.property_id = p_property
    and rf.processed_at is not null
    and lower(p.method) = 'cash'
    and (rf.processed_at at time zone v_tz)::date = p_date;

  return v_in - v_out;
end;
$$;

create or replace function public.close_day(
  p_property      uuid,
  p_date          date,
  p_counted_cents integer,
  p_note          text default null
)
returns table (expected_cents integer, counted_cents integer, difference_cents integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid; v_tz text; v_expected integer;
begin
  select organisation_id, time_zone into v_org, v_tz from public.properties where id = p_property;
  if not found then
    raise exception 'property_not_found' using errcode = 'P0002';
  end if;
  if not public.has_org_role(v_org, array['owner','admin','manager']::public.staff_role[]) then
    raise exception 'Only a manager or owner can close the day.' using errcode = '42501';
  end if;
  if p_date is null or p_date > (now() at time zone v_tz)::date then
    raise exception 'day_in_future' using errcode = '22023';
  end if;
  if p_counted_cents is null or p_counted_cents < 0 then
    raise exception 'invalid_count' using errcode = '22023';
  end if;
  if exists (select 1 from public.day_closes where property_id = p_property and business_date = p_date) then
    raise exception 'already_closed' using errcode = '22023';
  end if;

  v_expected := public.day_cash_expected(p_property, p_date);
  if p_counted_cents <> v_expected and coalesce(btrim(p_note), '') = '' then
    raise exception 'difference_needs_note' using errcode = '22023';
  end if;

  insert into public.day_closes (organisation_id, property_id, business_date, expected_cash_cents, counted_cash_cents, note, closed_by)
  values (v_org, p_property, p_date, v_expected, p_counted_cents, nullif(btrim(p_note), ''), auth.uid());

  return query select v_expected, p_counted_cents, p_counted_cents - v_expected;
end;
$$;

revoke all on function public.day_cash_expected(uuid, date) from public, anon;
revoke all on function public.close_day(uuid, date, integer, text) from public, anon;
grant execute on function public.day_cash_expected(uuid, date) to authenticated;
grant execute on function public.close_day(uuid, date, integer, text) to authenticated;

-- Bring every reservation in line with the uncapped rule once.
do $$
declare r record;
begin
  for r in select id from public.reservations loop
    perform public.recompute_folio(r.id);
  end loop;
end $$;

commit;
