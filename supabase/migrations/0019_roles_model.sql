-- 0019: Staff roles model and ownership transfer

begin;

-- ---------------------------------------------------------------------
-- Master owner
-- ---------------------------------------------------------------------
alter table public.staff_memberships add column if not exists is_master_owner boolean not null default false;

update public.staff_memberships sm set is_master_owner = true
where sm.id in (
  select distinct on (organisation_id) id
  from public.staff_memberships
  where role = 'owner' and is_active
  order by organisation_id, created_at, id)
  and not exists (select 1 from public.staff_memberships m
                  where m.organisation_id = sm.organisation_id and m.is_master_owner);

create unique index if not exists staff_memberships_one_master
  on public.staff_memberships (organisation_id) where is_master_owner;

create or replace function public.is_master_owner(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.staff_memberships sm
                 where sm.user_id = auth.uid() and sm.organisation_id = p_org
                   and sm.is_active and sm.is_master_owner);
$$;

-- Who may touch owner rows, and no new admins.
create or replace function public.guard_membership_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := coalesce(new.organisation_id, old.organisation_id);
begin
  -- The service role and the SQL editor have no JWT; transfer_master_owner sets the flag below.
  if auth.uid() is null or current_setting('app.master_transfer', true) = 'on' then
    return coalesce(new, old);
  end if;

  -- `admin` is retired. Nobody can be made one any more.
  if tg_op <> 'DELETE' and new.role = 'admin' and (tg_op = 'INSERT' or old.role is distinct from 'admin') then
    raise exception 'The admin role is retired. Use manager or owner.' using errcode = '42501';
  end if;

  -- the master owner seat moves only through transfer_master_owner.
  if tg_op <> 'INSERT' and old.is_master_owner
     and (tg_op = 'DELETE' or new.role <> 'owner' or not new.is_active or not new.is_master_owner) then
    raise exception 'The master owner cannot be removed, demoted or locked. Transfer the seat first.' using errcode = '42501';
  end if;
  if tg_op <> 'DELETE' and new.is_master_owner and (tg_op = 'INSERT' or not old.is_master_owner) then
    raise exception 'The master owner seat moves only by transfer.' using errcode = '42501';
  end if;

  -- only the master owner adds, demotes, locks or removes another owner.
  if (tg_op <> 'DELETE' and new.role = 'owner' and (tg_op = 'INSERT' or old.role <> 'owner'))
     or (tg_op <> 'INSERT' and old.role = 'owner'
         and (tg_op = 'DELETE' or new.role <> 'owner' or new.is_active is distinct from old.is_active)) then
    if not public.is_master_owner(v_org) then
      raise exception 'Only the master owner can add, change or remove an owner.' using errcode = '42501';
    end if;
  end if;

  return coalesce(new, old);
end;
$$;
drop trigger if exists guard_membership_rules on public.staff_memberships;
create trigger guard_membership_rules
  before insert or update or delete on public.staff_memberships
  for each row execute function public.guard_membership_rules();

create or replace function public.transfer_master_owner(p_new_owner_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_org uuid; v_me uuid;
begin
  select id, organisation_id into v_me, v_org from public.staff_memberships
   where user_id = auth.uid() and is_master_owner and is_active;
  if v_org is null then
    raise exception 'Only the master owner can transfer the seat.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.staff_memberships
                 where user_id = p_new_owner_user and organisation_id = v_org and role = 'owner' and is_active) then
    raise exception 'new_owner_must_be_an_owner' using errcode = '22023';
  end if;
  perform set_config('app.master_transfer', 'on', true);
  update public.staff_memberships set is_master_owner = false where id = v_me;
  update public.staff_memberships set is_master_owner = true
   where user_id = p_new_owner_user and organisation_id = v_org;
  perform set_config('app.master_transfer', 'off', true);
end;
$$;

-- the owner moves an existing admin to manager or owner.
create or replace function public.retire_admin(p_membership uuid, p_new_role public.staff_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_org uuid;
begin
  select organisation_id into v_org from public.staff_memberships where id = p_membership and role = 'admin';
  if v_org is null then raise exception 'not_an_admin' using errcode = 'P0002'; end if;
  if not public.has_org_role(v_org, array['owner']::public.staff_role[]) then
    raise exception 'Only an owner can retire an admin.' using errcode = '42501';
  end if;
  if p_new_role not in ('manager', 'owner') then raise exception 'new_role_must_be_manager_or_owner' using errcode = '22023'; end if;
  if p_new_role = 'owner' and not public.is_master_owner(v_org) then
    raise exception 'Only the master owner can add an owner.' using errcode = '42501';
  end if;
  update public.staff_memberships set role = p_new_role where id = p_membership;
end;
$$;

-- ---------------------------------------------------------------------
-- Property scope
-- ---------------------------------------------------------------------
create table if not exists public.staff_membership_properties (
  membership_id uuid not null references public.staff_memberships(id) on delete cascade,
  property_id   uuid not null references public.properties(id) on delete cascade,
  primary key (membership_id, property_id)
);
alter table public.staff_membership_properties enable row level security;
drop policy if exists staff_membership_properties_read on public.staff_membership_properties;
create policy staff_membership_properties_read on public.staff_membership_properties
  for select to authenticated
  using (membership_id in (select id from public.staff_memberships where user_id = auth.uid())
         or membership_id in (select m.id from public.staff_memberships m
                              where public.has_org_role(m.organisation_id, array['owner']::public.staff_role[])));
drop policy if exists staff_membership_properties_owner_write on public.staff_membership_properties;
create policy staff_membership_properties_owner_write on public.staff_membership_properties
  for all to authenticated
  using (membership_id in (select m.id from public.staff_memberships m
                           where public.has_org_role(m.organisation_id, array['owner']::public.staff_role[])))
  with check (membership_id in (select m.id from public.staff_memberships m
                           where public.has_org_role(m.organisation_id, array['owner']::public.staff_role[])));
revoke all on public.staff_membership_properties from anon;

-- True when the signed-in staff member's membership covers this property:
-- no property rows (and no legacy property_id) = every property.
create or replace function public.has_property_access(p_org uuid, p_property uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = auth.uid() and sm.organisation_id = p_org and sm.is_active
      and ((sm.property_id is null and not exists (select 1 from public.staff_membership_properties mp where mp.membership_id = sm.id))
           or sm.property_id = p_property
           or exists (select 1 from public.staff_membership_properties mp
                      where mp.membership_id = sm.id and mp.property_id = p_property)));
$$;

-- ---------------------------------------------------------------------
-- Read rules
-- ---------------------------------------------------------------------
drop policy if exists reservations_staff_read on public.reservations;
create policy reservations_staff_read on public.reservations
  for select to authenticated
  using (public.has_org_role(organisation_id, array['owner','admin','manager','reception']::public.staff_role[])
         and public.has_property_access(organisation_id, property_id));

drop policy if exists reservations_staff_write on public.reservations;
create policy reservations_staff_write on public.reservations
  for all to authenticated
  using (public.has_org_role(organisation_id, array['owner','admin','manager','reception']::public.staff_role[])
         and public.has_property_access(organisation_id, property_id))
  with check (public.has_org_role(organisation_id, array['owner','admin','manager','reception']::public.staff_role[])
         and public.has_property_access(organisation_id, property_id));

drop policy if exists guests_staff_read on public.guests;
create policy guests_staff_read on public.guests
  for select to authenticated
  using (public.has_org_role(organisation_id, array['owner','admin','manager','reception']::public.staff_role[]));

drop policy if exists payments_staff_read on public.payments;
create policy payments_staff_read on public.payments
  for select to authenticated
  using (public.has_org_role(organisation_id, array['owner','admin','manager','reception','accounts']::public.staff_role[]));

drop policy if exists refunds_staff_read on public.refunds;
create policy refunds_staff_read on public.refunds
  for select to authenticated
  using (payment_id in (select p.id from public.payments p
         where public.has_org_role(p.organisation_id,
               array['owner','admin','manager','reception','accounts']::public.staff_role[])));

drop policy if exists invoices_staff_read on public.invoices;
create policy invoices_staff_read on public.invoices
  for select to authenticated
  using (public.has_org_role(organisation_id, array['owner','admin','manager','reception','accounts']::public.staff_role[]));

drop policy if exists reservation_fees_staff_read on public.reservation_fees;
create policy reservation_fees_staff_read on public.reservation_fees
  for select to authenticated
  using (public.has_org_role(organisation_id, array['owner','admin','manager','reception','accounts']::public.staff_role[]));

-- Finance summary with no guest contacts: for accounts, manager, owner.
create or replace function public.finance_ledger(p_property uuid, p_from date, p_to date)
returns table (reference text, check_in date, check_out date, booking_status public.booking_status,
               payment_status public.payment_status, total_cents integer, paid_cents integer,
               fee_cents integer, balance_cents integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_org uuid;
begin
  select organisation_id into v_org from public.properties where id = p_property;
  if v_org is null or not public.has_org_role(v_org, array['owner','admin','manager','accounts']::public.staff_role[]) then
    raise exception 'You do not have permission to view the finance ledger.' using errcode = '42501';
  end if;
  return query
    select r.reference, r.check_in, r.check_out, r.booking_status, r.payment_status,
           r.total_amount_cents, r.amount_paid_cents, r.cancellation_fee_cents,
           case when r.booking_status in ('cancelled', 'no_show') then r.cancellation_fee_cents - r.amount_paid_cents
                else r.total_amount_cents - r.amount_paid_cents end
    from public.reservations r
    where r.property_id = p_property and r.check_in >= p_from and r.check_in <= p_to
    order by r.check_in, r.reference;
end;
$$;

-- What housekeeping sees instead of bookings: no names, no contacts, no money.
create or replace function public.housekeeping_board(p_property uuid, p_date date)
returns table (room_unit_id uuid, room_number text, floor text, status public.housekeeping_status,
               arriving boolean, staying boolean, leaving boolean, guests integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_org uuid;
begin
  select organisation_id into v_org from public.properties where id = p_property;
  if v_org is null or not public.has_org_role(v_org,
       array['owner','admin','manager','reception','housekeeping']::public.staff_role[]) then
    raise exception 'You do not have permission to view the housekeeping board.' using errcode = '42501';
  end if;
  return query
    select ru.id, ru.room_number::text, ru.floor::text, ru.status,
           coalesce(bool_or(r.check_in = p_date and r.booking_status in ('pending', 'confirmed')), false),
           coalesce(bool_or(r.booking_status = 'checked_in' and r.check_in <= p_date and r.check_out > p_date), false),
           coalesce(bool_or(r.booking_status = 'checked_in' and r.check_out = p_date), false),
           coalesce(max(r.adults + r.children) filter (where r.booking_status in ('pending', 'confirmed', 'checked_in')
                    and r.check_in <= p_date and r.check_out >= p_date), 0)::integer
    from public.room_units ru
    left join public.reservations r on r.room_unit_id = ru.id
         and r.booking_status in ('pending', 'confirmed', 'checked_in')
         and r.check_in <= p_date and r.check_out >= p_date
    where ru.property_id = p_property
    group by ru.id, ru.room_number, ru.floor, ru.status
    order by ru.room_number;
end;
$$;

-- ---------------------------------------------------------------------
-- Room fields: only a manager or owner may do more than clean.
-- ---------------------------------------------------------------------
create or replace function public.guard_room_unit_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_allowed text[] := array['status', 'notes', 'last_cleaned_at', 'updated_at'];
begin
  if auth.uid() is null or pg_trigger_depth() > 1 then return new; end if;
  select organisation_id into v_org from public.properties where id = old.property_id;
  if public.has_org_role(v_org, array['owner','admin','manager']::public.staff_role[]) then return new; end if;

  if (to_jsonb(new) - v_allowed) is distinct from (to_jsonb(old) - v_allowed) then
    raise exception 'Only a manager or owner can change a room''s details.' using errcode = '42501';
  end if;
  if new.status is distinct from old.status and new.status in ('inspected', 'out_of_service') then
    raise exception 'Only a manager or owner can mark a room inspected or out of service.' using errcode = '42501';
  end if;
  if old.status = 'out_of_service' and new.status is distinct from old.status then
    raise exception 'Only a manager or owner can return a room to service.' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists guard_room_unit_columns on public.room_units;
create trigger guard_room_unit_columns
  before update on public.room_units
  for each row execute function public.guard_room_unit_columns();

-- ---------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------
revoke all on function public.transfer_master_owner(uuid), public.retire_admin(uuid, public.staff_role),
  public.finance_ledger(uuid, date, date), public.housekeeping_board(uuid, date) from public, anon;
grant execute on function public.transfer_master_owner(uuid), public.retire_admin(uuid, public.staff_role),
  public.finance_ledger(uuid, date, date), public.housekeeping_board(uuid, date) to authenticated;
revoke all on function public.is_master_owner(uuid), public.has_property_access(uuid, uuid) from public, anon;
grant execute on function public.is_master_owner(uuid), public.has_property_access(uuid, uuid) to authenticated;

commit;
