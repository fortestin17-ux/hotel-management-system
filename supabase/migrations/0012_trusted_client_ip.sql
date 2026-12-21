-- 0012: Trusted client IP for throttling

begin;

create or replace function public.resolve_login_identifier(
  p_username text,
  p_password text
)
returns text
language plpgsql
volatile
security definer
set search_path = pg_catalog, public, auth, extensions
as $$
declare
  c_window    constant interval := interval '15 minutes';
  c_max_user  constant integer  := 5;
  c_max_ip    constant integer  := 30;
  v_user      text := lower(btrim(coalesce(p_username, '')));
  v_ip        text;
  v_headers   jsonb;
  v_hash      text;
  v_email     text;
  v_ok        boolean := false;
begin
  -- Best-effort client address behind PostgREST; absent for SQL-editor calls.
  begin
    v_headers := current_setting('request.headers', true)::jsonb;
    v_ip := nullif(btrim(coalesce(
      v_headers ->> 'cf-connecting-ip',
      v_headers ->> 'x-real-ip',
      -- last entry only: earlier ones are supplied by the caller
      (select btrim(e) from regexp_split_to_table(coalesce(v_headers ->> 'x-forwarded-for', ''), ',') with ordinality as t(e, n)
         order by n desc limit 1)
    )), '');
  exception when others then
    v_ip := null;
  end;

  if v_user = '' or length(v_user) > 64 then
    return null;
  end if;

  delete from public.login_attempts where created_at < now() - interval '1 day';

  if (select count(*) from public.login_attempts
        where kind = 'user' and key = v_user and created_at > now() - c_window) >= c_max_user
     or (v_ip is not null and (select count(*) from public.login_attempts
        where kind = 'ip' and key = v_ip and created_at > now() - c_window) >= c_max_ip) then
    return null;
  end if;

  select u.email, u.encrypted_password into v_email, v_hash
  from public.login_usernames n
  join auth.users u on u.id = n.user_id
  where lower(n.username) = v_user
  limit 1;

  if v_hash is not null and v_hash <> '' then
    v_ok := extensions.crypt(p_password, v_hash) = v_hash;
  else
    perform extensions.crypt(coalesce(p_password, ''),
      '$2a$10$abcdefghijklmnopqrstuuAbCdEfGhIjKlMnOpQrStUvWxYz01234');  -- equalise timing
  end if;

  if v_ok then
    delete from public.login_attempts where kind = 'user' and key = v_user;
    return v_email;
  end if;

  insert into public.login_attempts(kind, key) values ('user', v_user);
  if v_ip is not null then
    insert into public.login_attempts(kind, key) values ('ip', v_ip);
  end if;
  return null;
end;
$$;

revoke all on function public.resolve_login_identifier(text, text) from public;
grant execute on function public.resolve_login_identifier(text, text) to anon, authenticated;

commit;

-- Verify (from outside, anon key): 31 wrong guesses on 31 different usernames,
-- then the CORRECT password for a test user -> expect NULL (IP locked).
-- Repeat that last call with a made-up `X-Forwarded-For: 203.0.113.77` header ->
-- must STILL be NULL. If it returns the email the header is still trusted; if
-- unrelated users start locking each other out, the chosen header is a shared
-- proxy address and the order above needs changing.
