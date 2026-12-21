-- 0015: Check-out with outstanding balance

begin;

create or replace function public.check_out(
  p_reservation uuid,
  p_reason      text default null
)
returns table (due_cents integer, paid_cents integer, balance_cents integer, refund_due_cents integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org     uuid;
  v_status  public.booking_status;
  v_balance integer;
  v_manager boolean;
  v_staff   boolean;
begin
  select organisation_id, booking_status into v_org, v_status
  from public.reservations where id = p_reservation for update;
  if not found then
    raise exception 'reservation_not_found' using errcode = 'P0002';
  end if;

  v_manager := public.has_org_role(v_org, array['owner','admin','manager']::public.staff_role[]);
  v_staff := v_manager or public.has_org_role(v_org, array['reception']::public.staff_role[]);
  if not v_staff then
    raise exception 'You do not have permission to check a guest out.' using errcode = '42501';
  end if;
  if v_status <> 'checked_in' then
    raise exception 'not_checked_in' using errcode = '22023';
  end if;

  select f.balance_cents into v_balance from public.folio(p_reservation) f;

  if coalesce(v_balance, 0) > 0 then
    if not v_manager then
      raise exception 'balance_owing' using errcode = '42501';
    end if;
    if coalesce(btrim(p_reason), '') = '' then
      raise exception 'reason_required' using errcode = '22023';
    end if;
    update public.reservations
       set booking_status = 'checked_out',
           checked_out_at = now(),
           internal_notes = coalesce(internal_notes || E'\n', '')
             || 'Checked out with $' || to_char(v_balance / 100.0, 'FM999999990.00')
             || ' owing, approved: ' || btrim(p_reason)
     where id = p_reservation;
  else
    update public.reservations
       set booking_status = 'checked_out', checked_out_at = now()
     where id = p_reservation;
  end if;

  return query select f.due_cents, f.paid_cents, f.balance_cents, f.refund_due_cents
               from public.folio(p_reservation) f;
end;
$$;

revoke all on function public.check_out(uuid, text) from public, anon;
grant execute on function public.check_out(uuid, text) to authenticated;

-- The browser may not skip the rule by updating the row itself (every check-out goes through check_out).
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

  if new.booking_status = 'checked_out' and old.booking_status is distinct from 'checked_out' then
    raise exception 'Use the check-out action; a stay with a balance owing needs a manager''s approval.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

commit;
