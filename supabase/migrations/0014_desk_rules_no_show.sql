-- 0014: Front-desk rules and no-show handling

begin;

-- ---------------------------------------------------------------------
-- 4. Folio: no_show behaves like cancelled (due = the fee).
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
    when v_status in ('cancelled', 'no_show') then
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
    select case when r.booking_status in ('cancelled', 'no_show') then r.cancellation_fee_cents
                else r.total_amount_cents end as due) d
  where r.id = p_reservation;
$$;

-- ---------------------------------------------------------------------
-- 5. Settle Balance: say "nothing owing" instead of "amount must be positive".
-- ---------------------------------------------------------------------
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
  if v_balance <= 0 then
    raise exception 'nothing_owing' using errcode = '22023';
  end if;
  return public.record_payment(p_reservation, v_balance, p_method);
end;
$$;

-- ---------------------------------------------------------------------
-- 1. Cancel: the front desk is limited.
-- ---------------------------------------------------------------------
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

  v_manager := public.has_org_role(v_org,
       array['owner','admin','manager']::public.staff_role[]);
  v_staff := v_manager or public.has_org_role(v_org,
       array['reception']::public.staff_role[]);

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

  -- the front desk cancels only when no money was taken and the guest has not checked in,
  -- and always says why. Anything else (a fee, a refund, a started stay) is a manager's decision.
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
    perform public.recompute_folio(p_reservation);
  end if;

  return query select f.due_cents, f.paid_cents, f.balance_cents, f.refund_due_cents
               from public.folio(p_reservation) f;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Set the fee / refund afterwards: managers and owners only.
-- ---------------------------------------------------------------------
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
       array['owner','admin','manager']::public.staff_role[]) then
    raise exception 'Only a manager or owner can set a fee or make a refund.' using errcode = '42501';
  end if;
  if v_status not in ('cancelled', 'no_show') then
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

-- ---------------------------------------------------------------------
-- 3. No-show: a manager or owner confirms it.
--    Eligible once the guest has not checked in by the check-out time of the day AFTER
--    arrival, on the hotel's own clock. The booking is released and the money follows the
--    same rules as a cancellation: the fee is stored and invoiced, a refund is optional.
-- ---------------------------------------------------------------------
create or replace function public.no_show_due_at(p_reservation uuid)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select ((r.check_in + 1) + p.check_out_time) at time zone p.time_zone
  from public.reservations r
  join public.properties p on p.id = r.property_id
  where r.id = p_reservation;
$$;

create or replace function public.mark_no_show(
  p_reservation uuid,
  p_fee_cents   integer,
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
  v_due_at timestamptz;
begin
  select organisation_id, booking_status, total_amount_cents, reference
    into v_org, v_status, v_total, v_ref
  from public.reservations where id = p_reservation for update;
  if not found then
    raise exception 'reservation_not_found' using errcode = 'P0002';
  end if;
  if not public.has_org_role(v_org,
       array['owner','admin','manager']::public.staff_role[]) then
    raise exception 'Only a manager or owner can confirm a no-show.' using errcode = '42501';
  end if;
  if v_status not in ('pending', 'confirmed') then
    raise exception 'not_eligible_for_no_show' using errcode = '22023';
  end if;

  v_due_at := public.no_show_due_at(p_reservation);
  if v_due_at is null or now() < v_due_at then
    raise exception 'no_show_too_early' using errcode = '22023';
  end if;

  update public.reservations
     set booking_status = 'no_show'   -- cancelled_at stays empty: the table requires it only for 'cancelled'
   where id = p_reservation;

  perform public.apply_cancellation_money(p_reservation, v_org, v_ref, v_total,
            coalesce(p_fee_cents, 0), coalesce(p_refund, false), p_reason);

  return query select f.due_cents, f.paid_cents, f.balance_cents, f.refund_due_cents
               from public.folio(p_reservation) f;
end;
$$;

revoke all on function public.no_show_due_at(uuid) from public, anon;
revoke all on function public.mark_no_show(uuid, integer, boolean, text) from public, anon;
grant execute on function public.no_show_due_at(uuid) to authenticated;
grant execute on function public.mark_no_show(uuid, integer, boolean, text) to authenticated;

commit;
