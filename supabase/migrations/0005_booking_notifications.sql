-- 0005: Booking notification queue

alter table public.notifications
  add column if not exists reservation_id uuid references public.reservations(id) on delete cascade,
  add column if not exists property_id uuid references public.properties(id) on delete cascade;

create index if not exists notifications_reservation_idx
  on public.notifications (reservation_id);

create or replace function public.notify_new_reservation()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_guest_name text;
  v_property_name text;
begin
  select g.full_name into v_guest_name
  from public.guests g where g.id = new.guest_id;

  select p.name into v_property_name
  from public.properties p where p.id = new.property_id;

  -- Each active staff member receives an individual notification, allowing
  -- unread state to remain private per account under the existing RLS policy.
  insert into public.notifications (
    user_id, title, body, category, reservation_id, property_id
  )
  select sm.user_id,
         'New booking confirmed',
         coalesce(v_guest_name, 'A guest') || ' booked ' || new.reference ||
           ' at ' || coalesce(v_property_name, 'the hotel') ||
           ' (' || to_char(new.check_in, 'DD Mon YYYY') || ' – ' ||
           to_char(new.check_out, 'DD Mon YYYY') || ').',
         'booking_new', new.id, new.property_id
  from public.staff_memberships sm
  where sm.organisation_id = new.organisation_id
    and sm.is_active
    and sm.user_id is distinct from new.booked_by_user_id;

  -- The guest also receives a durable confirmation in their own account.
  if new.booked_by_user_id is not null then
    insert into public.notifications (
      user_id, title, body, category, reservation_id, property_id
    ) values (
      new.booked_by_user_id,
      'Booking confirmed',
      'Your booking ' || new.reference || ' at ' || coalesce(v_property_name, 'the hotel') ||
        ' is confirmed for ' || to_char(new.check_in, 'DD Mon YYYY') || '.',
      'booking_confirmed', new.id, new.property_id
    );
  end if;

  return new;

-- A notification is an advisory side effect, but this trigger runs inside the
-- booking's own transaction. Without this handler any fault here -- a grant
-- revoked later, a constraint added to notifications, a malformed
-- membership row -- would roll back the guest's reservation. Losing a bell
-- entry is acceptable; losing a confirmed booking is not. The warning keeps
-- the failure visible in the Postgres logs rather than silent.
exception
  when others then
    raise warning 'notify_new_reservation skipped for reservation %: %',
      new.id, sqlerrm;
    return new;
end $$;

drop trigger if exists notify_new_reservation on public.reservations;
create trigger notify_new_reservation
  after insert on public.reservations
  for each row execute function public.notify_new_reservation();

revoke all on function public.notify_new_reservation() from public;

-- Realtime delivery. Without this the client's postgres_changes subscription
-- is created but never receives an event, leaving the 30-second poll in
-- AdminLayout as the only path and the bell lagging behind a new booking.
-- REPLICA IDENTITY FULL lets subscribers see the row on UPDATE (mark-as-read)
-- as well as on INSERT.
alter table public.notifications replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
