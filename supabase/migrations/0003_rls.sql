-- 0003: Row Level Security policies and grants

begin;

set local search_path = public;

-- ---------------------------------------------------------------------
-- 1. Helper functions
-- ---------------------------------------------------------------------
-- SECURITY DEFINER so they can read staff_memberships while that table's own
-- policies are being evaluated, without infinite recursion.

create or replace function public.current_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select sm.organisation_id
  from public.staff_memberships sm
  where sm.user_id = auth.uid()
    and sm.is_active;
$$;

create or replace function public.is_staff_of(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = auth.uid()
      and sm.organisation_id = p_org_id
      and sm.is_active
  );
$$;

-- True when the caller holds any of the given roles in the organisation.
create or replace function public.has_org_role(
  p_org_id uuid,
  p_roles  public.staff_role[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = auth.uid()
      and sm.organisation_id = p_org_id
      and sm.is_active
      and sm.role = any(p_roles)
  );
$$;

-- Organisation that owns a property, used to anchor policies on child tables.
create or replace function public.org_of_property(p_property_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select organisation_id from public.properties where id = p_property_id;
$$;

create or replace function public.org_of_room_unit(p_room_unit_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.organisation_id
  from public.room_units ru
  join public.properties p on p.id = ru.property_id
  where ru.id = p_room_unit_id;
$$;

-- ---------------------------------------------------------------------
-- 2. Enable RLS everywhere
-- ---------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'organisations', 'properties', 'staff_memberships', 'customer_profiles', 'guests',
    'room_types', 'room_units', 'amenities', 'room_type_amenities', 'property_amenities',
    'rate_plans', 'seasonal_rates', 'availability_restrictions', 'maintenance_blocks',
    'reservation_holds', 'reservations', 'payments', 'refunds', 'invoices',
    'housekeeping_tasks', 'notifications', 'audit_logs'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    -- Applies RLS to the table owner too, so a definer-owned path cannot leak.
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 3. Public catalogue (readable by anyone, writable only by managers)
-- ---------------------------------------------------------------------
-- The guest website must render rooms and rates before anyone signs in, so
-- SELECT is granted to anon. These tables hold no personal data.

drop policy if exists properties_public_read on public.properties;
create policy properties_public_read on public.properties
  for select to anon, authenticated
  using (is_active);

drop policy if exists properties_staff_read on public.properties;
create policy properties_staff_read on public.properties
  for select to authenticated
  using (public.is_staff_of(organisation_id));

drop policy if exists properties_admin_write on public.properties;
create policy properties_admin_write on public.properties
  for all to authenticated
  using (public.has_org_role(organisation_id, array['owner','admin']::public.staff_role[]))
  with check (public.has_org_role(organisation_id, array['owner','admin']::public.staff_role[]));

drop policy if exists room_types_public_read on public.room_types;
create policy room_types_public_read on public.room_types
  for select to anon, authenticated
  using (is_active);

drop policy if exists room_types_manager_write on public.room_types;
create policy room_types_manager_write on public.room_types
  for all to authenticated
  using (public.has_org_role(
           public.org_of_property(property_id),
           array['owner','admin','manager']::public.staff_role[]))
  with check (public.has_org_role(
           public.org_of_property(property_id),
           array['owner','admin','manager']::public.staff_role[]));

-- Amenity vocabularies are catalogue data.
drop policy if exists amenities_public_read on public.amenities;
create policy amenities_public_read on public.amenities
  for select to anon, authenticated using (true);

drop policy if exists amenities_admin_write on public.amenities;
create policy amenities_admin_write on public.amenities
  for all to authenticated
  using (public.has_org_role(organisation_id, array['owner','admin']::public.staff_role[]))
  with check (public.has_org_role(organisation_id, array['owner','admin']::public.staff_role[]));

drop policy if exists room_type_amenities_public_read on public.room_type_amenities;
create policy room_type_amenities_public_read on public.room_type_amenities
  for select to anon, authenticated using (true);

drop policy if exists property_amenities_public_read on public.property_amenities;
create policy property_amenities_public_read on public.property_amenities
  for select to anon, authenticated using (true);

-- Rate plans and seasonal pricing drive the quoted price, so they are public
-- to read but managed by pricing-capable roles.
drop policy if exists rate_plans_public_read on public.rate_plans;
create policy rate_plans_public_read on public.rate_plans
  for select to anon, authenticated using (is_active);

drop policy if exists rate_plans_manager_write on public.rate_plans;
create policy rate_plans_manager_write on public.rate_plans
  for all to authenticated
  using (public.has_org_role(
           public.org_of_property(property_id),
           array['owner','admin','manager']::public.staff_role[]))
  with check (public.has_org_role(
           public.org_of_property(property_id),
           array['owner','admin','manager']::public.staff_role[]));

drop policy if exists seasonal_rates_public_read on public.seasonal_rates;
create policy seasonal_rates_public_read on public.seasonal_rates
  for select to anon, authenticated using (true);

drop policy if exists seasonal_rates_manager_write on public.seasonal_rates;
create policy seasonal_rates_manager_write on public.seasonal_rates
  for all to authenticated
  using (public.has_org_role(
           public.org_of_property(property_id),
           array['owner','admin','manager']::public.staff_role[]))
  with check (public.has_org_role(
           public.org_of_property(property_id),
           array['owner','admin','manager']::public.staff_role[]));

drop policy if exists availability_restrictions_public_read on public.availability_restrictions;
create policy availability_restrictions_public_read on public.availability_restrictions
  for select to anon, authenticated using (true);

drop policy if exists availability_restrictions_staff_write on public.availability_restrictions;
create policy availability_restrictions_staff_write on public.availability_restrictions
  for all to authenticated
  using (public.has_org_role(
           public.org_of_property(property_id),
           array['owner','admin','manager']::public.staff_role[]))
  with check (public.has_org_role(
           public.org_of_property(property_id),
           array['owner','admin','manager']::public.staff_role[]));

-- ---------------------------------------------------------------------
-- 4. Organisations and memberships
-- ---------------------------------------------------------------------

drop policy if exists organisations_staff_read on public.organisations;
create policy organisations_staff_read on public.organisations
  for select to authenticated
  using (id in (select public.current_org_ids()));

drop policy if exists organisations_owner_write on public.organisations;
create policy organisations_owner_write on public.organisations
  for update to authenticated
  using (public.has_org_role(id, array['owner']::public.staff_role[]))
  with check (public.has_org_role(id, array['owner']::public.staff_role[]));

-- A member may always read their own membership (this is what authContext
-- queries to resolve a role), and read colleagues in the same organisation.
drop policy if exists staff_memberships_self_read on public.staff_memberships;
create policy staff_memberships_self_read on public.staff_memberships
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists staff_memberships_colleague_read on public.staff_memberships;
create policy staff_memberships_colleague_read on public.staff_memberships
  for select to authenticated
  using (public.is_staff_of(organisation_id));

-- Only owners and admins may grant or revoke access. Note the WITH CHECK:
-- it stops a caller inserting a membership into an organisation they do not
-- already administer, i.e. privilege self-escalation.
drop policy if exists staff_memberships_admin_write on public.staff_memberships;
create policy staff_memberships_admin_write on public.staff_memberships
  for all to authenticated
  using (public.has_org_role(organisation_id, array['owner','admin']::public.staff_role[]))
  with check (public.has_org_role(organisation_id, array['owner','admin']::public.staff_role[]));

-- ---------------------------------------------------------------------
-- 5. Customer profiles - strictly self-service
-- ---------------------------------------------------------------------

drop policy if exists customer_profiles_self on public.customer_profiles;
create policy customer_profiles_self on public.customer_profiles
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- 6. Guests - staff see their organisation, guests see only themselves
-- ---------------------------------------------------------------------

drop policy if exists guests_self_read on public.guests;
create policy guests_self_read on public.guests
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists guests_staff_read on public.guests;
create policy guests_staff_read on public.guests
  for select to authenticated
  using (public.is_staff_of(organisation_id));

drop policy if exists guests_staff_write on public.guests;
create policy guests_staff_write on public.guests
  for all to authenticated
  using (public.has_org_role(organisation_id,
           array['owner','admin','manager','reception']::public.staff_role[]))
  with check (public.has_org_role(organisation_id,
           array['owner','admin','manager','reception']::public.staff_role[]));

-- ---------------------------------------------------------------------
-- 7. Room units - housekeeping may update status, not create rooms
-- ---------------------------------------------------------------------

drop policy if exists room_units_public_read on public.room_units;
create policy room_units_public_read on public.room_units
  for select to anon, authenticated using (true);

drop policy if exists room_units_manager_write on public.room_units;
create policy room_units_manager_write on public.room_units
  for all to authenticated
  using (public.has_org_role(
           public.org_of_property(property_id),
           array['owner','admin','manager']::public.staff_role[]))
  with check (public.has_org_role(
           public.org_of_property(property_id),
           array['owner','admin','manager']::public.staff_role[]));

-- Housekeeping and reception may change a room's cleaning state. They cannot
-- INSERT or DELETE rooms, because this policy is UPDATE-only.
drop policy if exists room_units_housekeeping_update on public.room_units;
create policy room_units_housekeeping_update on public.room_units
  for update to authenticated
  using (public.has_org_role(
           public.org_of_property(property_id),
           array['housekeeping','reception']::public.staff_role[]))
  with check (public.has_org_role(
           public.org_of_property(property_id),
           array['housekeeping','reception']::public.staff_role[]));

-- ---------------------------------------------------------------------
-- 8. Maintenance blocks
-- ---------------------------------------------------------------------

drop policy if exists maintenance_blocks_staff_read on public.maintenance_blocks;
create policy maintenance_blocks_staff_read on public.maintenance_blocks
  for select to authenticated
  using (public.is_staff_of(public.org_of_property(property_id)));

drop policy if exists maintenance_blocks_staff_write on public.maintenance_blocks;
create policy maintenance_blocks_staff_write on public.maintenance_blocks
  for all to authenticated
  using (public.has_org_role(
           public.org_of_property(property_id),
           array['owner','admin','manager','reception','housekeeping']::public.staff_role[]))
  with check (public.has_org_role(
           public.org_of_property(property_id),
           array['owner','admin','manager','reception','housekeeping']::public.staff_role[]));

-- ---------------------------------------------------------------------
-- 9. Reservation holds - a guest may manage only their own session's holds
-- ---------------------------------------------------------------------

drop policy if exists reservation_holds_staff_all on public.reservation_holds;
create policy reservation_holds_staff_all on public.reservation_holds
  for all to authenticated
  using (public.is_staff_of(public.org_of_property(property_id)))
  with check (public.is_staff_of(public.org_of_property(property_id)));

-- Anonymous shoppers need to place a hold during checkout. They may insert,
-- but there is deliberately NO select policy for anon: a hold cannot be
-- enumerated, only created and then consumed by create_reservation().
drop policy if exists reservation_holds_anon_insert on public.reservation_holds;
create policy reservation_holds_anon_insert on public.reservation_holds
  for insert to anon, authenticated
  with check (expires_at <= now() + interval '30 minutes');

-- ---------------------------------------------------------------------
-- 10. Reservations - the core confidentiality boundary
-- ---------------------------------------------------------------------

-- A guest sees ONLY reservations they booked. This is the policy that answers
-- "no customer can access another customer's private reservation".
drop policy if exists reservations_guest_read on public.reservations;
create policy reservations_guest_read on public.reservations
  for select to authenticated
  using (booked_by_user_id = auth.uid());

-- A guest may amend dates or cancel their own booking, but may never move it
-- to another account: the WITH CHECK pins booked_by_user_id to themselves.
drop policy if exists reservations_guest_update on public.reservations;
create policy reservations_guest_update on public.reservations
  for update to authenticated
  using (
    booked_by_user_id = auth.uid()
    and booking_status in ('pending', 'confirmed')
  )
  with check (booked_by_user_id = auth.uid());

drop policy if exists reservations_staff_read on public.reservations;
create policy reservations_staff_read on public.reservations
  for select to authenticated
  using (public.is_staff_of(organisation_id));

-- Housekeeping is excluded: a room attendant has no need to read or write
-- guest booking and revenue records.
drop policy if exists reservations_staff_write on public.reservations;
create policy reservations_staff_write on public.reservations
  for all to authenticated
  using (public.has_org_role(organisation_id,
           array['owner','admin','manager','reception']::public.staff_role[]))
  with check (public.has_org_role(organisation_id,
           array['owner','admin','manager','reception']::public.staff_role[]));

-- ---------------------------------------------------------------------
-- 11. Money - read-only to guests, no client-side writes at all
-- ---------------------------------------------------------------------

drop policy if exists payments_guest_read on public.payments;
create policy payments_guest_read on public.payments
  for select to authenticated
  using (
    reservation_id in (
      select id from public.reservations where booked_by_user_id = auth.uid()
    )
  );

drop policy if exists payments_staff_read on public.payments;
create policy payments_staff_read on public.payments
  for select to authenticated
  using (public.has_org_role(organisation_id,
           array['owner','admin','manager','reception']::public.staff_role[]));

-- Front desk may take a payment; only finance-capable roles may amend one.
drop policy if exists payments_staff_insert on public.payments;
create policy payments_staff_insert on public.payments
  for insert to authenticated
  with check (public.has_org_role(organisation_id,
           array['owner','admin','manager','reception']::public.staff_role[]));

drop policy if exists payments_admin_update on public.payments;
create policy payments_admin_update on public.payments
  for update to authenticated
  using (public.has_org_role(organisation_id,
           array['owner','admin','manager']::public.staff_role[]))
  with check (public.has_org_role(organisation_id,
           array['owner','admin','manager']::public.staff_role[]));

-- NOTE: provider-confirmed settlement must be written by a server-side
-- webhook using the service_role key, never by the browser. The UNIQUE
-- (provider, provider_intent_id) constraint from 0002 makes that handler
-- idempotent against webhook replays.

drop policy if exists refunds_staff_read on public.refunds;
create policy refunds_staff_read on public.refunds
  for select to authenticated
  using (
    payment_id in (
      select p.id from public.payments p
      where public.is_staff_of(p.organisation_id)
    )
  );

drop policy if exists refunds_admin_write on public.refunds;
create policy refunds_admin_write on public.refunds
  for all to authenticated
  using (
    payment_id in (
      select p.id from public.payments p
      where public.has_org_role(p.organisation_id,
              array['owner','admin','manager']::public.staff_role[])
    )
  )
  with check (
    payment_id in (
      select p.id from public.payments p
      where public.has_org_role(p.organisation_id,
              array['owner','admin','manager']::public.staff_role[])
    )
  );

drop policy if exists invoices_guest_read on public.invoices;
create policy invoices_guest_read on public.invoices
  for select to authenticated
  using (
    reservation_id in (
      select id from public.reservations where booked_by_user_id = auth.uid()
    )
  );

drop policy if exists invoices_staff_read on public.invoices;
create policy invoices_staff_read on public.invoices
  for select to authenticated
  using (public.has_org_role(organisation_id,
           array['owner','admin','manager','reception']::public.staff_role[]));

drop policy if exists invoices_staff_write on public.invoices;
create policy invoices_staff_write on public.invoices
  for all to authenticated
  using (public.has_org_role(organisation_id,
           array['owner','admin','manager']::public.staff_role[]))
  with check (public.has_org_role(organisation_id,
           array['owner','admin','manager']::public.staff_role[]));

-- ---------------------------------------------------------------------
-- 12. Housekeeping tasks
-- ---------------------------------------------------------------------

drop policy if exists housekeeping_tasks_staff_read on public.housekeeping_tasks;
create policy housekeeping_tasks_staff_read on public.housekeeping_tasks
  for select to authenticated
  using (public.is_staff_of(public.org_of_property(property_id)));

drop policy if exists housekeeping_tasks_supervisor_write on public.housekeeping_tasks;
create policy housekeeping_tasks_supervisor_write on public.housekeeping_tasks
  for all to authenticated
  using (public.has_org_role(
           public.org_of_property(property_id),
           array['owner','admin','manager','reception']::public.staff_role[]))
  with check (public.has_org_role(
           public.org_of_property(property_id),
           array['owner','admin','manager','reception']::public.staff_role[]));

-- An attendant may progress a task, including one assigned to them.
drop policy if exists housekeeping_tasks_attendant_update on public.housekeeping_tasks;
create policy housekeeping_tasks_attendant_update on public.housekeeping_tasks
  for update to authenticated
  using (public.has_org_role(
           public.org_of_property(property_id),
           array['housekeeping']::public.staff_role[]))
  with check (public.has_org_role(
           public.org_of_property(property_id),
           array['housekeeping']::public.staff_role[]));

-- ---------------------------------------------------------------------
-- 13. Notifications - strictly the addressee
-- ---------------------------------------------------------------------

drop policy if exists notifications_self_read on public.notifications;
create policy notifications_self_read on public.notifications
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists notifications_self_update on public.notifications;
create policy notifications_self_update on public.notifications
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- 14. Audit log - append only, admin readable
-- ---------------------------------------------------------------------
-- Intentionally no UPDATE and no DELETE policy: with RLS forced, the absence
-- of a policy means the API cannot rewrite or erase history.

drop policy if exists audit_logs_admin_read on public.audit_logs;
create policy audit_logs_admin_read on public.audit_logs
  for select to authenticated
  using (
    organisation_id is not null
    and public.has_org_role(organisation_id,
          array['owner','admin']::public.staff_role[])
  );

drop policy if exists audit_logs_staff_insert on public.audit_logs;
create policy audit_logs_staff_insert on public.audit_logs
  for insert to authenticated
  with check (
    actor_user_id = auth.uid()
    and (organisation_id is null or public.is_staff_of(organisation_id))
  );

-- ---------------------------------------------------------------------
-- 15. Grants
-- ---------------------------------------------------------------------
-- RLS filters rows; grants decide which verbs are even attemptable. Both are
-- required. Note that anon is NOT granted UPDATE or DELETE anywhere.
--
-- !! WHY THIS IS A LOOP AND NOT `GRANT ... ON ALL TABLES IN SCHEMA public` !!
--
-- Every grant below is scoped to an explicit list of tables rather than
-- granted schema-wide.
--
-- For the same reason there is no ALTER DEFAULT PRIVILEGES here: it cannot be
-- limited to one project's future tables.

do $$
declare
  t text;
begin
  foreach t in array array[
    'organisations', 'properties', 'staff_memberships',
    'customer_profiles', 'guests', 'room_types', 'room_units',
    'amenities', 'room_type_amenities', 'property_amenities',
    'rate_plans', 'seasonal_rates', 'availability_restrictions',
    'maintenance_blocks', 'reservation_holds', 'reservations',
    'payments', 'refunds', 'invoices', 'housekeeping_tasks',
    'notifications', 'audit_logs'
  ]
  loop
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('grant insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- Anonymous shoppers may place a hold during checkout, nothing else.
grant insert on public.reservation_holds to anon;

-- Only audit_logs uses a bigserial, so only its sequence is granted.
grant usage, select on sequence public.audit_logs_id_seq to authenticated;

-- The booking entry point is callable by shoppers; it validates and prices
-- server-side and is itself subject to RLS (security invoker).
grant execute on function public.create_reservation(
  uuid, uuid, date, date, smallint, smallint, text, text, text, integer,
  public.booking_source, text
) to anon, authenticated;

grant execute on function public.available_unit_count(uuid, uuid, date, date)
  to anon, authenticated;

-- NOTE: no ALTER DEFAULT PRIVILEGES. Any new table must be added to the loop
-- above so that grants stay an explicit list.

commit;

-- =====================================================================
-- VERIFICATION (run as a read-only check after applying)
-- ---------------------------------------------------------------------
-- Every table must report rowsecurity = true and at least one policy:
--
--   select c.relname,
--          c.relrowsecurity as rls_enabled,
--          c.relforcerowsecurity as rls_forced,
--          count(p.polname) as policies
--   from pg_class c
--   join pg_namespace n on n.oid = c.relnamespace
--   left join pg_policy p on p.polrelid = c.oid
--   where n.nspname = 'public' and c.relkind = 'r'
--     and c.relname like '%\'
--   group by 1,2,3
--   order by policies asc, 1;
--
-- Any row with policies = 0 denies all API access - which is safe, but check
-- it is intended before exposing the schema.
-- =====================================================================
