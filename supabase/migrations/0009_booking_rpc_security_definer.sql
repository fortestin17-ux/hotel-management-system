-- 0009: Booking RPCs as security definer

begin;

-- ---------------------------------------------------------------------
-- availability must see every reservation, whoever asks.
-- Body untouched (so it stays whatever the rename migration made it);
-- only the execution context changes.
-- ---------------------------------------------------------------------
alter function public.available_unit_count(uuid, uuid, date, date) security definer;

-- ---------------------------------------------------------------------
-- a guest (or anon shopper) can complete a booking.
-- ---------------------------------------------------------------------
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
  p_special_requests text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org_id      uuid;
  v_base_rate   integer;
  v_min_stay    smallint;
  v_max_stay    smallint;
  v_nights      integer;
  v_total       integer;
  v_available   integer;
  v_guest_id    uuid;
  v_reservation uuid;
  v_reference   text;
begin
  if p_check_out <= p_check_in then
    raise exception 'invalid_stay' using errcode = 'check_violation';
  end if;

  v_nights := p_check_out - p_check_in;

  select pr.organisation_id, rt.base_rate_cents, rt.min_stay_nights, rt.max_stay_nights
    into v_org_id, v_base_rate, v_min_stay, v_max_stay
  from public.room_types rt
  join public.properties pr on pr.id = rt.property_id
  where rt.id = p_room_type_id
    and rt.property_id = p_property_id
    and rt.is_active
    and pr.is_active;

  if v_org_id is null then
    raise exception 'unknown_room_type' using errcode = 'foreign_key_violation';
  end if;

  -- RLS no longer limits the caller, so the rule lives here: only staff of
  -- this organisation may record a booking as phone, walk-in or an OTA.
  if p_source <> 'direct_website' and not public.is_staff_of(v_org_id) then
    raise exception 'source_not_allowed' using errcode = 'insufficient_privilege';
  end if;

  if v_nights < v_min_stay then
    raise exception 'below_min_stay' using errcode = 'check_violation';
  end if;

  if v_max_stay is not null and v_nights > v_max_stay then
    raise exception 'above_max_stay' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_room_type_id::text, 0));

  v_available := public.available_unit_count(
    p_property_id, p_room_type_id, p_check_in, p_check_out
  );

  if coalesce(v_available, 0) < 1 then
    raise exception 'no_availability' using errcode = 'check_violation';
  end if;

  v_total := greatest(coalesce(p_total_cents, 0), v_base_rate * v_nights);

  insert into public.guests (organisation_id, user_id, full_name, email, phone)
  values (v_org_id, auth.uid(), p_guest_name, p_guest_email, p_guest_phone)
  returning id into v_guest_id;

  v_reference := 'VEL-' || upper(substr(md5(
    clock_timestamp()::text || random()::text || p_guest_email || p_room_type_id::text
  ), 1, 8));

  insert into public.reservations (
    organisation_id, property_id, room_type_id, guest_id, booked_by_user_id,
    reference, check_in, check_out, adults, children,
    base_rate_cents, total_amount_cents,
    booking_status, payment_status, source, special_requests
  )
  values (
    v_org_id, p_property_id, p_room_type_id, v_guest_id, auth.uid(),
    v_reference, p_check_in, p_check_out, p_adults, p_children,
    v_base_rate, v_total,
    'confirmed', 'pending', p_source, p_special_requests
  )
  returning id into v_reservation;

  return v_reservation;
end;
$$;

comment on function public.create_reservation is
  'Transactional booking entry point (SECURITY DEFINER). Validates stay rules, restricts non-direct sources to staff, serialises on room type, re-checks availability and prices server-side.';

-- A definer function must not be callable by roles that were never meant to.
revoke all on function public.create_reservation(
  uuid, uuid, date, date, smallint, smallint, text, text, text, integer,
  public.booking_source, text) from public;
revoke all on function public.available_unit_count(uuid, uuid, date, date) from public;
grant execute on function public.create_reservation(
  uuid, uuid, date, date, smallint, smallint, text, text, text, integer,
  public.booking_source, text) to anon, authenticated;
grant execute on function public.available_unit_count(uuid, uuid, date, date)
  to anon, authenticated;

commit;

-- ---------------------------------------------------------------------
-- Verify after running:
--   select proname, prosecdef from pg_proc
--   where proname in ('create_reservation','available_unit_count'); -- both true
-- Then, as a signed-in guest (or anon) in the app: book the last room of a
-- type; a second shopper must now get "sold out". A guest sending source
-- 'phone' must get source_not_allowed.
-- ---------------------------------------------------------------------
