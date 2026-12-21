-- 0013: Money ledger: folio, payments, refunds

begin;

-- ---------------------------------------------------------------------
-- 1. Fee ledger
-- ---------------------------------------------------------------------
create table if not exists public.reservation_fees (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete restrict,
  reservation_id  uuid not null references public.reservations(id) on delete restrict,
  kind            text not null default 'cancellation_fee',
  amount_cents    integer not null,
  gst_cents       integer not null,
  reason          text,
  created_by      uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  constraint reservation_fees_kind check (kind in ('cancellation_fee')),
  constraint reservation_fees_amount check (amount_cents > 0 and gst_cents >= 0 and gst_cents <= amount_cents),
  constraint reservation_fees_one_per_kind unique (reservation_id, kind)
);
create index if not exists reservation_fees_reservation_idx on public.reservation_fees (reservation_id);

alter table public.reservations
  add column if not exists cancellation_fee_cents integer not null default 0;
alter table public.reservations
  drop constraint if exists reservations_fee_non_negative;
alter table public.reservations
  add constraint reservations_fee_non_negative check (cancellation_fee_cents >= 0);

alter table public.reservation_fees enable row level security;

drop policy if exists reservation_fees_staff_read on public.reservation_fees;
create policy reservation_fees_staff_read on public.reservation_fees
  for select to authenticated
  using (public.has_org_role(organisation_id,
           array['owner','admin','manager','reception']::public.staff_role[]));

drop policy if exists reservation_fees_guest_read on public.reservation_fees;
create policy reservation_fees_guest_read on public.reservation_fees
  for select to authenticated
  using (reservation_id in (
    select id from public.reservations where booked_by_user_id = auth.uid()));

-- ---------------------------------------------------------------------
-- 2. The ledger is written by functions only: drop every client write policy.
-- ---------------------------------------------------------------------
do $$
declare r record;
begin
  for r in
    select policyname, tablename from pg_policies
    where schemaname = 'public'
      and tablename in ('payments', 'refunds')
      and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
  loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 3. Derive the reservation's money fields from the ledger.
-- ---------------------------------------------------------------------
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
  v_net       integer;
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

  v_net  := greatest(0, v_collected - v_refunded);
  v_paid := least(v_net, v_total);

  v_pay := (case
    when v_status = 'cancelled' then
      case
        when v_fee > 0 and v_net >= v_fee then 'paid'
        when v_fee = 0 and v_net = 0 and v_refunded > 0 then 'refunded'
        when v_net > 0 then 'deposit_paid'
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

-- Replaces the old payments-only trigger body; the trigger itself stays.
create or replace function public.recompute_payment_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.recompute_folio(coalesce(new.reservation_id, old.reservation_id));
  return null;
end;
$$;

create or replace function public.recompute_folio_from_refund()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_res uuid;
begin
  select reservation_id into v_res from public.payments
  where id = coalesce(new.payment_id, old.payment_id);
  perform public.recompute_folio(v_res);
  return null;
end;
$$;

drop trigger if exists recompute_folio_refunds on public.refunds;
create trigger recompute_folio_refunds
  after insert or update or delete on public.refunds
  for each row execute function public.recompute_folio_from_refund();

drop trigger if exists recompute_folio_fees on public.reservation_fees;
create trigger recompute_folio_fees
  after insert or update or delete on public.reservation_fees
  for each row execute function public.recompute_payment_status();

-- ---------------------------------------------------------------------
-- 4. Guard: money columns follow the ledger. Functions in this file run as
--    their owner, so they are allowed; a browser session is not.
-- ---------------------------------------------------------------------
create or replace function public.guard_reservation_money()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is null
     or pg_trigger_depth() > 1
     or current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if new.payment_status is distinct from old.payment_status
     or new.amount_paid_cents is distinct from old.amount_paid_cents
     or new.cancellation_fee_cents is distinct from old.cancellation_fee_cents then
    raise exception 'Payment status and amount paid follow the payment records; record a payment instead.'
      using errcode = '42501';
  end if;

  if (new.total_amount_cents is distinct from old.total_amount_cents
      or new.base_rate_cents is distinct from old.base_rate_cents)
     and not public.has_org_role(old.organisation_id,
           array['owner','admin','manager']::public.staff_role[]) then
    raise exception 'Only a manager or owner may change a booking price.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. One formula for "what is owed"
-- ---------------------------------------------------------------------
create or replace function public.folio(p_reservation uuid)
returns table (due_cents integer, paid_cents integer, balance_cents integer, refund_due_cents integer)
language sql
stable
set search_path = ''
as $$
  select d.due,
         r.amount_paid_cents,
         greatest(0, d.due - r.amount_paid_cents),
         greatest(0, r.amount_paid_cents - d.due)
  from public.reservations r
  cross join lateral (
    select case when r.booking_status = 'cancelled' then r.cancellation_fee_cents
                else r.total_amount_cents end as due) d
  where r.id = p_reservation;
$$;

-- ---------------------------------------------------------------------
-- 6. Write functions
-- ---------------------------------------------------------------------

-- the organisation always comes from the booking, never from the client.
create or replace function public.record_payment(
  p_reservation  uuid,
  p_amount_cents integer,
  p_method       text default 'card'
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
  if v_balance <= 0 then
    raise exception 'nothing_owing' using errcode = '22023';
  end if;
  if p_amount_cents > v_balance then
    raise exception 'exceeds_balance' using errcode = '22023';
  end if;

  insert into public.payments (organisation_id, reservation_id, amount_cents, method, status, received_at)
  values (v_org, p_reservation, p_amount_cents, coalesce(nullif(trim(p_method), ''), 'manual'), 'paid', now())
  returning id into v_id;

  return v_id;
end;
$$;

-- Settle Balance is one ledger entry for exactly what is owing.
create or replace function public.settle_balance(p_reservation uuid, p_method text default 'manual')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_balance integer;
begin
  select balance_cents into v_balance from public.folio(p_reservation);
  if v_balance is null then
    raise exception 'reservation_not_found' using errcode = 'P0002';
  end if;
  return public.record_payment(p_reservation, v_balance, p_method);
end;
$$;

-- Internal: store the fee agreed at this moment, invoice it, and return
-- what the guest paid above the fee when asked. Only called by the two
-- functions below, after they checked who is calling.
create or replace function public.apply_cancellation_money(
  p_reservation uuid, p_org uuid, p_reference text, p_total integer,
  p_fee integer, p_refund boolean, p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gst  integer;
  v_left integer;
  v_pay  record;
  v_take integer;
begin
  if p_fee < 0 or p_fee > p_total then
    raise exception 'fee_out_of_range' using errcode = '22023';
  end if;

  if p_fee > 0 then
    v_gst := round(p_fee / 11.0)::integer;
    insert into public.reservation_fees
      (organisation_id, reservation_id, kind, amount_cents, gst_cents, reason, created_by)
    values (p_org, p_reservation, 'cancellation_fee', p_fee, v_gst, p_reason, auth.uid());

    -- The invoice is a saved document: it states the fee as it was on this day.
    insert into public.invoices (organisation_id, reservation_id, invoice_number, total_cents, gst_cents)
    values (p_org, p_reservation, 'CX-' || p_reference, p_fee, v_gst);
  else
    perform public.recompute_folio(p_reservation);
  end if;

  if p_refund then
    select f.refund_due_cents into v_left from public.folio(p_reservation) f;
    v_left := coalesce(v_left, 0);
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
      values (v_pay.id, v_take, coalesce(p_reason, 'Cancellation refund'), now(), auth.uid());
      v_left := v_left - v_take;
    end loop;
  end if;
end;
$$;

-- Cancel a booking. Staff may set the fee and refund in the same step. A guest
-- may cancel only their own booking and never sets a fee: staff apply the fee
-- afterwards with apply_cancellation().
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
  v_org    uuid;
  v_status public.booking_status;
  v_total  integer;
  v_ref    text;
  v_owner  uuid;
  v_staff  boolean;
begin
  select organisation_id, booking_status, total_amount_cents, reference, booked_by_user_id
    into v_org, v_status, v_total, v_ref, v_owner
  from public.reservations where id = p_reservation for update;
  if not found then
    raise exception 'reservation_not_found' using errcode = 'P0002';
  end if;

  v_staff := public.has_org_role(v_org,
       array['owner','admin','manager','reception']::public.staff_role[]);
  if not v_staff and not (v_owner is not null and v_owner = auth.uid()) then
    raise exception 'You do not have permission to cancel this booking.' using errcode = '42501';
  end if;
  if v_status = 'cancelled' then
    raise exception 'already_cancelled' using errcode = '22023';
  end if;
  if v_status in ('checked_out', 'checked_in') and not v_staff then
    raise exception 'Please contact the hotel to change a stay that has started.' using errcode = '42501';
  end if;
  if v_status = 'checked_out' then
    raise exception 'A completed stay cannot be cancelled.' using errcode = '22023';
  end if;

  update public.reservations
     set booking_status = 'cancelled', cancelled_at = now()
   where id = p_reservation;

  if v_staff then
    perform public.apply_cancellation_money(p_reservation, v_org, v_ref, v_total,
              coalesce(p_fee_cents, 0), coalesce(p_refund, false), p_reason);
  else
    perform public.recompute_folio(p_reservation);
  end if;

  return query select f.due_cents, f.paid_cents, f.balance_cents, f.refund_due_cents
               from public.folio(p_reservation) f;
end;
$$;

-- Staff: set the fee (and refund) on a booking the guest already cancelled.
create or replace function public.apply_cancellation(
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
  v_org    uuid;
  v_status public.booking_status;
  v_total  integer;
  v_ref    text;
  v_fee    integer;
begin
  select organisation_id, booking_status, total_amount_cents, reference, cancellation_fee_cents
    into v_org, v_status, v_total, v_ref, v_fee
  from public.reservations where id = p_reservation for update;
  if not found then
    raise exception 'reservation_not_found' using errcode = 'P0002';
  end if;
  if not public.has_org_role(v_org,
       array['owner','admin','manager','reception']::public.staff_role[]) then
    raise exception 'You do not have permission to change this booking.' using errcode = '42501';
  end if;
  if v_status <> 'cancelled' then
    raise exception 'not_cancelled' using errcode = '22023';
  end if;
  if v_fee > 0 and coalesce(p_fee_cents, 0) > 0 then
    raise exception 'fee_already_set' using errcode = '22023';
  end if;

  perform public.apply_cancellation_money(p_reservation, v_org, v_ref, v_total,
            coalesce(p_fee_cents, 0), coalesce(p_refund, false), p_reason);

  return query select f.due_cents, f.paid_cents, f.balance_cents, f.refund_due_cents
               from public.folio(p_reservation) f;
end;
$$;

revoke all on function public.record_payment(uuid, integer, text) from public, anon;
revoke all on function public.settle_balance(uuid, text) from public, anon;
revoke all on function public.cancel_reservation(uuid, integer, boolean, text) from public, anon;
revoke all on function public.apply_cancellation(uuid, integer, boolean, text) from public, anon;
revoke all on function public.apply_cancellation_money(uuid, uuid, text, integer, integer, boolean, text) from public, anon, authenticated;
revoke all on function public.recompute_folio(uuid) from public, anon, authenticated;
revoke all on function public.folio(uuid) from public, anon;
grant execute on function public.record_payment(uuid, integer, text) to authenticated;
grant execute on function public.settle_balance(uuid, text) to authenticated;
grant execute on function public.cancel_reservation(uuid, integer, boolean, text) to authenticated;
grant execute on function public.apply_cancellation(uuid, integer, boolean, text) to authenticated;
grant execute on function public.folio(uuid) to authenticated;

-- Existing rows: bring every reservation in line with the ledger once.
do $$
declare r record;
begin
  for r in select id from public.reservations loop
    perform public.recompute_folio(r.id);
  end loop;
end $$;

commit;
