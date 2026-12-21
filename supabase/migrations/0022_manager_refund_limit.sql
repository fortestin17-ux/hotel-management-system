-- 0022: Manager refund limit

begin;

alter table public.organisations add column if not exists manager_refund_limit_cents integer;
alter table public.organisations drop constraint if exists organisations_refund_limit;
alter table public.organisations add constraint organisations_refund_limit
  check (manager_refund_limit_cents is null or manager_refund_limit_cents >= 0);

-- Owner only. Null clears the limit (managers may then refund any amount).
create or replace function public.set_manager_refund_limit(p_org uuid, p_cents integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_before integer;
begin
  if not public.has_org_role(p_org, array['owner']::public.staff_role[]) then
    raise exception 'Only the owner can set the refund limit.' using errcode = '42501';
  end if;
  if p_cents is not null and p_cents < 0 then
    raise exception 'invalid_limit' using errcode = '22023';
  end if;
  select manager_refund_limit_cents into v_before from public.organisations where id = p_org;
  update public.organisations set manager_refund_limit_cents = p_cents where id = p_org;
  insert into public.audit_logs (organisation_id, actor_user_id, action, entity_type, entity_id, before_state, after_state)
  values (p_org, auth.uid(), 'refund_limit.set', 'organisation', p_org::text,
          jsonb_build_object('limit_cents', v_before), jsonb_build_object('limit_cents', p_cents));
end;
$$;
revoke all on function public.set_manager_refund_limit(uuid, integer) from public, anon;
grant execute on function public.set_manager_refund_limit(uuid, integer) to authenticated;

-- The check. Applies only to a signed-in manager/admin; the owner and internal jobs are not limited.
create or replace function public.enforce_manager_refund_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org   uuid;
  v_res   uuid;
  v_limit integer;
  v_role  public.staff_role;
  v_total integer;
begin
  if auth.uid() is null then return new; end if;
  select p.organisation_id, p.reservation_id into v_org, v_res from public.payments p where p.id = new.payment_id;
  if v_org is null then return new; end if;
  select o.manager_refund_limit_cents into v_limit from public.organisations o where o.id = v_org;
  if v_limit is null then return new; end if;
  select sm.role into v_role from public.staff_memberships sm
   where sm.user_id = auth.uid() and sm.organisation_id = v_org and sm.is_active;
  if v_role is null or v_role = 'owner' then return new; end if;
  select coalesce(sum(rf.amount_cents), 0) into v_total
  from public.refunds rf join public.payments p on p.id = rf.payment_id
  where p.reservation_id = v_res;
  if v_total + new.amount_cents > v_limit then
    raise exception 'refund_over_limit' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists enforce_manager_refund_limit on public.refunds;
create trigger enforce_manager_refund_limit before insert on public.refunds
  for each row execute function public.enforce_manager_refund_limit();

commit;
