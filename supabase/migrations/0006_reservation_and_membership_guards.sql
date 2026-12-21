-- 0006: Reservation and staff-membership guards

begin;

set local search_path = public;

-- ---------------------------------------------------------------------
-- C10a. Bookings are cancelled, never deleted. No role may DELETE a row.
-- ---------------------------------------------------------------------
drop policy if exists reservations_staff_write on public.reservations;

drop policy if exists reservations_staff_insert on public.reservations;
create policy reservations_staff_insert on public.reservations
  for insert to authenticated
  with check (public.has_org_role(organisation_id,
           array['owner','admin','manager','reception']::public.staff_role[]));

drop policy if exists reservations_staff_update on public.reservations;
create policy reservations_staff_update on public.reservations
  for update to authenticated
  using (public.has_org_role(organisation_id,
           array['owner','admin','manager','reception']::public.staff_role[]))
  with check (public.has_org_role(organisation_id,
           array['owner','admin','manager','reception']::public.staff_role[]));

revoke delete on public.reservations from authenticated;

-- ---------------------------------------------------------------------
-- C10b + Money columns on a reservation.
--   * amount_paid_cents and payment_status are derived from payments by
--     recompute_payment_status(); nobody may write them directly.
--   * total_amount_cents and base_rate_cents change only for owner, admin,
--     manager (price changes are a manager action).
-- The derived update runs inside the payments trigger (trigger depth > 1) and
-- is allowed. Callers with no JWT (service role, SQL editor) are allowed.
-- ---------------------------------------------------------------------
create or replace function public.guard_reservation_money()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is null or pg_trigger_depth() > 1 then
    return new;
  end if;

  if new.payment_status is distinct from old.payment_status
     or new.amount_paid_cents is distinct from old.amount_paid_cents then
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

drop trigger if exists guard_reservation_money on public.reservations;
create trigger guard_reservation_money
  before update on public.reservations
  for each row execute function public.guard_reservation_money();

-- ---------------------------------------------------------------------
-- C4 prerequisite. recompute_payment_status() (migration 0002) assigned a
-- CASE of bare string literals to the enum column payment_status. That
-- resolves to text and Postgres rejects the assignment ("column payment_status
-- is of type payment_status but expression is of type text"), so INSERTing
-- any payment row failed. Replaced with explicit enum casts; logic unchanged.
-- ---------------------------------------------------------------------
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
         payment_status = (case
           when v_total is null or v_total = 0 then 'pending'
           when v_settled >= v_total then 'paid'
           when v_settled > 0 then 'deposit_paid'
           else 'pending'
         end)::public.payment_status
   where id = v_reservation;

  return null;
end;
$$;

-- ---------------------------------------------------------------------
-- Only owners write staff memberships. The legacy `admin` role keeps its
-- operating rights elsewhere but can no longer grant itself or anyone else
-- access. (Standard section 3: the owner creates, locks and revokes staff.)
-- ---------------------------------------------------------------------
drop policy if exists staff_memberships_admin_write on public.staff_memberships;
drop policy if exists staff_memberships_owner_write on public.staff_memberships;
create policy staff_memberships_owner_write on public.staff_memberships
  for all to authenticated
  using (public.has_org_role(organisation_id, array['owner']::public.staff_role[]))
  with check (public.has_org_role(organisation_id, array['owner']::public.staff_role[]));

-- The last active owner of an organisation cannot be removed, demoted or
-- locked by a signed-in user.
create or replace function public.guard_last_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return coalesce(new, old);
  end if;

  if old.role = 'owner' and old.is_active
     and (tg_op = 'DELETE' or new.role <> 'owner' or not new.is_active)
     and not exists (
       select 1 from public.staff_memberships sm
       where sm.organisation_id = old.organisation_id
         and sm.role = 'owner'
         and sm.is_active
         and sm.id <> old.id
     ) then
    raise exception 'The last owner cannot be removed, demoted or locked.'
      using errcode = '42501';
  end if;

  return coalesce(new, old);
end;
$$;

drop trigger if exists guard_last_owner on public.staff_memberships;
create trigger guard_last_owner
  before update or delete on public.staff_memberships
  for each row execute function public.guard_last_owner();

commit;
