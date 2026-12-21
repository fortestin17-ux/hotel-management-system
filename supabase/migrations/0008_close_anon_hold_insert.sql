-- 0008: Restrict anonymous hold inserts

begin;

drop policy if exists reservation_holds_anon_insert on public.reservation_holds;

-- Belt and braces: anon never needed table privileges on holds.
revoke insert, update, delete on public.reservation_holds from anon;

-- Hold expiry housekeeping: remove long-expired rows so the table cannot grow
-- without bound. Call from pg_cron or manually.
create or replace function public.purge_expired_holds()
returns integer
language sql
security definer
set search_path = public
as $$
  with d as (
    delete from public.reservation_holds
    where expires_at < now() - interval '1 day'
    returning 1
  )
  select count(*)::integer from d;
$$;
revoke all on function public.purge_expired_holds() from public, anon, authenticated;

commit;
