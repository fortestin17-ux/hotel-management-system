-- 0023: Audit log writable by server only

begin;

do $$
declare p record;
begin
  for p in select policyname from pg_policies
           where schemaname = 'public' and tablename = 'audit_logs' and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
  loop
    execute format('drop policy %I on public.audit_logs', p.policyname);
  end loop;
end $$;

revoke insert, update, delete, truncate on public.audit_logs from anon, authenticated;

commit;
