-- 0004: Username sign-in resolver

create table if not exists public.login_usernames (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  created_at timestamptz not null default now(),
  constraint login_username_format
    check (username ~ '^[a-z0-9][a-z0-9._-]{2,31}$')
);

create unique index if not exists login_usernames_unique
  on public.login_usernames (lower(username));

alter table public.login_usernames enable row level security;

drop policy if exists login_usernames_self_read on public.login_usernames;
create policy login_usernames_self_read on public.login_usernames
  for select to authenticated using (user_id = auth.uid());

-- Existing accounts receive a stable username from the email local-part.
-- A short user-id suffix is added only when that name is already occupied.
do $$
declare
  account record;
  base_name text;
  candidate text;
begin
  for account in select id, email from auth.users where email is not null loop
    if not exists (select 1 from public.login_usernames where user_id = account.id) then
      base_name := left(regexp_replace(lower(split_part(account.email, '@', 1)), '[^a-z0-9._-]+', '', 'g'), 25);
      if length(base_name) < 3 then base_name := 'user'; end if;
      candidate := base_name;
      if exists (select 1 from public.login_usernames where lower(username) = candidate) then
        candidate := left(base_name, 25) || '-' || left(account.id::text, 6);
      end if;
      insert into public.login_usernames(user_id, username) values (account.id, candidate);
    end if;
  end loop;
end $$;

-- New email/password accounts receive a username automatically.
create or replace function public.create_login_username()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  base_name text;
  candidate text;
begin
  if new.email is null then return new; end if;
  base_name := left(regexp_replace(lower(split_part(new.email, '@', 1)), '[^a-z0-9._-]+', '', 'g'), 25);
  if length(base_name) < 3 then base_name := 'user'; end if;
  candidate := base_name;
  if exists (select 1 from public.login_usernames where lower(username) = candidate) then
    candidate := left(base_name, 25) || '-' || left(new.id::text, 6);
  end if;
  insert into public.login_usernames(user_id, username)
  values (new.id, candidate) on conflict (user_id) do nothing;
  return new;
end $$;

drop trigger if exists create_login_username on auth.users;
create trigger create_login_username
  after insert on auth.users
  for each row execute function public.create_login_username();

-- This function does not reveal whether a username exists. It returns an email
-- only when the caller has already supplied the correct password.
create or replace function public.resolve_login_identifier(
  p_username text,
  p_password text
)
returns text
language sql
security definer
set search_path = pg_catalog, public, auth, extensions
as $$
  select u.email
  from public.login_usernames n
  join auth.users u on u.id = n.user_id
  where lower(n.username) = lower(btrim(p_username))
    and u.encrypted_password is not null
    and u.encrypted_password <> ''
    and extensions.crypt(p_password, u.encrypted_password) = u.encrypted_password
  limit 1
$$;

revoke all on function public.resolve_login_identifier(text, text) from public;
grant execute on function public.resolve_login_identifier(text, text) to anon, authenticated;

