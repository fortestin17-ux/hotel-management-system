-- 0024: Guest enquiries

begin;

create table if not exists public.enquiries (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  property_id     uuid not null references public.properties(id) on delete cascade,
  kind            text not null,
  name            text not null,
  email           text not null,
  phone           text,
  subject         text,
  message         text,
  party_size      integer,
  preferred_date  date,
  status          text not null default 'new',
  handled_by      uuid references auth.users(id) on delete set null,
  handled_at      timestamptz,
  created_at      timestamptz not null default now(),
  constraint enquiries_kind check (kind in ('contact', 'dining')),
  constraint enquiries_status check (status in ('new', 'done')),
  constraint enquiries_party check (party_size is null or party_size between 1 and 50)
);
create index if not exists enquiries_org_idx on public.enquiries (organisation_id, status, created_at desc);
create index if not exists enquiries_email_idx on public.enquiries (lower(email), created_at);

alter table public.enquiries enable row level security;
drop policy if exists enquiries_staff_read on public.enquiries;
create policy enquiries_staff_read on public.enquiries for select to authenticated
  using (public.has_org_role(organisation_id, array['owner','admin','manager','reception']::public.staff_role[]));
revoke all on public.enquiries from anon, authenticated;
grant select on public.enquiries to authenticated;

-- A visitor (no account needed) sends an enquiry. Checked here, not in the browser.
create or replace function public.submit_enquiry(
  p_property_id    uuid,
  p_kind           text,
  p_name           text,
  p_email          text,
  p_phone          text    default null,
  p_subject        text    default null,
  p_message        text    default null,
  p_party_size     integer default null,
  p_preferred_date date    default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid; v_status text; v_id uuid; v_recent integer;
begin
  if p_kind is null or p_kind not in ('contact', 'dining') then
    raise exception 'invalid_enquiry' using errcode = '22023';
  end if;
  if coalesce(btrim(p_name), '') = '' or char_length(p_name) > 120
     or p_email is null or p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(p_email) > 200
     or char_length(coalesce(p_message, '')) > 4000 or char_length(coalesce(p_subject, '')) > 200
     or char_length(coalesce(p_phone, '')) > 40 then
    raise exception 'invalid_enquiry' using errcode = '22023';
  end if;
  if p_kind = 'contact' and coalesce(btrim(p_message), '') = '' then
    raise exception 'invalid_enquiry' using errcode = '22023';
  end if;
  if p_kind = 'dining' and (p_party_size is null or p_party_size not between 1 and 50) then
    raise exception 'invalid_enquiry' using errcode = '22023';
  end if;

  select p.organisation_id, o.status into v_org, v_status
  from public.properties p join public.organisations o on o.id = p.organisation_id
  where p.id = p_property_id and p.is_active;
  if v_org is null then raise exception 'invalid_enquiry' using errcode = '22023'; end if;
  if v_status <> 'active' then raise exception 'org_suspended' using errcode = 'check_violation'; end if;

  -- Not a substitute for Turnstile: at most 5 an hour from one email address, 100 an hour for one hotel.
  select count(*) into v_recent from public.enquiries
   where lower(email) = lower(btrim(p_email)) and created_at > now() - interval '1 hour';
  if v_recent >= 5 then raise exception 'rate_limited' using errcode = 'check_violation'; end if;
  select count(*) into v_recent from public.enquiries
   where organisation_id = v_org and created_at > now() - interval '1 hour';
  if v_recent >= 100 then raise exception 'rate_limited' using errcode = 'check_violation'; end if;

  insert into public.enquiries (organisation_id, property_id, kind, name, email, phone, subject, message, party_size, preferred_date)
  values (v_org, p_property_id, p_kind, btrim(p_name), lower(btrim(p_email)), nullif(btrim(coalesce(p_phone, '')), ''),
          nullif(btrim(coalesce(p_subject, '')), ''), nullif(btrim(coalesce(p_message, '')), ''), p_party_size, p_preferred_date)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.submit_enquiry(uuid, text, text, text, text, text, text, integer, date) from public;
grant execute on function public.submit_enquiry(uuid, text, text, text, text, text, text, integer, date) to anon, authenticated;

-- Front desk, manager or owner marks an enquiry as dealt with (or back to new).
create or replace function public.set_enquiry_status(p_id uuid, p_done boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_org uuid;
begin
  select organisation_id into v_org from public.enquiries where id = p_id;
  if v_org is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not public.has_org_role(v_org, array['owner','admin','manager','reception']::public.staff_role[]) then
    raise exception 'Only front desk, a manager or the owner can handle enquiries.' using errcode = '42501';
  end if;
  update public.enquiries
     set status = case when p_done then 'done' else 'new' end,
         handled_by = case when p_done then auth.uid() else null end,
         handled_at = case when p_done then now() else null end
   where id = p_id;
end;
$$;
revoke all on function public.set_enquiry_status(uuid, boolean) from public, anon;
grant execute on function public.set_enquiry_status(uuid, boolean) to authenticated;

commit;
