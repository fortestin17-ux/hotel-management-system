-- 0010: Online booking rate limits

begin;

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
  v_tz          text;
  v_today       date;
  v_unpaid      integer;
  v_is_staff    boolean;
  -- limits (proposed values, owner has not confirmed them).
  c_max_days_ahead constant integer := 365;
  c_max_unpaid     constant integer := 2;
begin
  if p_check_out <= p_check_in then
    raise exception 'invalid_stay' using errcode = 'check_violation';
  end if;

  v_nights := p_check_out - p_check_in;

  select pr.organisation_id, rt.base_rate_cents, rt.min_stay_nights, rt.max_stay_nights, pr.time_zone
    into v_org_id, v_base_rate, v_min_stay, v_max_stay, v_tz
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
  v_is_staff := public.is_staff_of(v_org_id);
  if p_source <> 'direct_website' and not v_is_staff then
    raise exception 'source_not_allowed' using errcode = 'insufficient_privilege';
  end if;

  -- shopper limits. Staff are exempt: they book phone and walk-in
  -- guests, sometimes for today or several at once.
  if not v_is_staff then
    v_today := (now() at time zone v_tz)::date;   -- hotel's own date

    if p_check_in < v_today then
      raise exception 'check_in_in_past' using errcode = 'check_violation';
    end if;
    if p_check_in > v_today + c_max_days_ahead then
      raise exception 'too_far_ahead' using errcode = 'check_violation';
    end if;

    -- Serialise per email so two parallel requests cannot both pass the count.
    -- (Always taken before the room-type lock below, so no lock-order cycle.)
    perform pg_advisory_xact_lock(hashtextextended('unpaid:' || lower(p_guest_email), 0));

    -- Unpaid = still pending/confirmed, no payment recorded, stay not over.
    -- Matches by email OR by signed-in account, so changing the typed email
    -- does not reset the count for a logged-in user.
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
  'Transactional booking entry point (SECURITY DEFINER). Shopper limits: <=365 days ahead, not in the past, <=2 unpaid per email/account; staff exempt. Restricts non-direct sources to staff, serialises on room type, re-checks availability, prices server-side.';

revoke all on function public.create_reservation(
  uuid, uuid, date, date, smallint, smallint, text, text, text, integer,
  public.booking_source, text) from public;
grant execute on function public.create_reservation(
  uuid, uuid, date, date, smallint, smallint, text, text, text, integer,
  public.booking_source, text) to anon, authenticated;

commit;
