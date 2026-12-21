-- 0025: Organisation details

begin;

create or replace function public.set_organisation_details(p_org uuid, p_legal_name text, p_abn text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name   text := nullif(btrim(coalesce(p_legal_name, '')), '');
  v_abn    text := nullif(regexp_replace(coalesce(p_abn, ''), '\s', '', 'g'), '');
  v_before jsonb;
begin
  if not public.has_org_role(p_org, array['owner']::public.staff_role[]) then
    raise exception 'Only the owner can change the business details.' using errcode = '42501';
  end if;
  if v_abn is not null and v_abn !~ '^[0-9]{11}$' then
    raise exception 'invalid_abn' using errcode = '22023';
  end if;
  select jsonb_build_object('legal_name', legal_name, 'abn', abn) into v_before
    from public.organisations where id = p_org;
  update public.organisations set legal_name = v_name, abn = v_abn where id = p_org;
  insert into public.audit_logs (organisation_id, actor_user_id, action, entity_type, entity_id, before_state, after_state)
  values (p_org, auth.uid(), 'organisation.details_set', 'organisation', p_org::text,
          v_before, jsonb_build_object('legal_name', v_name, 'abn', v_abn));
end;
$$;
revoke all on function public.set_organisation_details(uuid, text, text) from public, anon;
grant execute on function public.set_organisation_details(uuid, text, text) to authenticated;

commit;
