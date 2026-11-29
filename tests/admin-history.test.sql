\set ON_ERROR_STOP on
\ir supabase.test.sql
create role service_role bypassrls;
\ir ../supabase/admin-history.sql
\ir ../supabase/admin-history.sql

set role service_role;
insert into public.admin_history values (1,'{"days":{}}');
insert into public.admin_history values (1,'{"days":{},"current":{"archive":7}}')
  on conflict (id) do update set snapshot = excluded.snapshot;
reset role;

set role anon;
do $$
begin
  begin
    perform public.admin_snapshot();
    raise exception 'Anonymous RPC access must be denied';
  exception when insufficient_privilege then null;
  end;
  begin
    perform snapshot from public.admin_history;
    raise exception 'Anonymous table access must be denied';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

set role authenticated;
do $$
begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
  if public.admin_snapshot() is distinct from '{"days":{},"current":{"archive":7}}'::jsonb then
    raise exception 'Confirmed owner must read the snapshot';
  end if;
  begin
    update public.admin_history set snapshot = '{}';
    raise exception 'Owner write access must be denied';
  exception when insufficient_privilege then null;
  end;
  for i in 2..3 loop
    perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000' || i,false);
    if exists (select 1 from public.admin_history) then
      raise exception 'RLS must hide the snapshot from non-owners';
    end if;
    begin
      perform public.admin_snapshot();
      raise exception 'Non-owner RPC access must be denied';
    exception when insufficient_privilege then null;
    end;
  end loop;
end $$;
reset role;
select 'Admin history migration, service writer, and owner-only reads passed' as result;
