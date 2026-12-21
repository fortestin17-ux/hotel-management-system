-- 0007: Guest reservation column guard

begin;

set local search_path = public;

create or replace function public.guard_reservation_guest_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  -- Columns a guest may change.
  v_allowed text[] := array['special_requests', 'booking_status', 'cancelled_at', 'updated_at'];
  v_generated text[];
begin
  if auth.uid() is null or pg_trigger_depth() > 1 then
    return new;
  end if;

  -- Staff are governed by guard_reservation_money and their RLS policy.
  if public.has_org_role(old.organisation_id,
       array['owner','admin','manager','reception','housekeeping']::public.staff_role[]) then
    return new;
  end if;

  -- Stored generated columns (nights, gst_amount_cents, balance_due_cents,
  -- stay_period, ...) are computed AFTER BEFORE-row triggers, so NEW holds stale
  -- values for them and a plain old/new comparison would flag every update.
  -- They cannot be written directly and follow from columns checked here, so
  -- they are looked up from the catalogue and ignored.
  select coalesce(array_agg(a.attname::text), '{}') into v_generated
  from pg_catalog.pg_attribute a
  where a.attrelid = 'public.reservations'::regclass
    and a.attgenerated <> '' and not a.attisdropped;
  v_allowed := v_allowed || v_generated;

  if (to_jsonb(new) - v_allowed) is distinct from (to_jsonb(old) - v_allowed) then
    raise exception 'Guests may only cancel a booking or edit its special requests; contact the property to change anything else.'
      using errcode = '42501';
  end if;

  if new.booking_status is distinct from old.booking_status
     and not (new.booking_status = 'cancelled'
              and old.booking_status in ('pending', 'confirmed')) then
    raise exception 'Guests may only cancel a pending or confirmed booking.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists guard_reservation_guest_columns on public.reservations;
create trigger guard_reservation_guest_columns
  before update on public.reservations
  for each row execute function public.guard_reservation_guest_columns();

commit;

-- ---------------------------------------------------------------------
-- Verify after running (as a signed-in GUEST in the SQL editor's
-- "impersonate user" mode, or through the app):
--   update reservations set room_type_id = '<other type>' where id = '<own booking>';   -- must FAIL (42501)
--   update reservations set special_requests = 'late arrival' where id = '<own booking>'; -- must SUCCEED
--   update reservations set booking_status = 'cancelled', cancelled_at = now() where id = '<own booking>'; -- must SUCCEED
--   update reservations set booking_status = 'checked_in' where id = '<own booking>';     -- must FAIL (42501)
-- A staff member can still check guests in, assign rooms and edit dates.
-- ---------------------------------------------------------------------
