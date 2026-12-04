\set ON_ERROR_STOP on
\ir admin-history.test.sql
\ir ../supabase/admin-query.sql
\ir ../supabase/admin-query.sql

insert into public.usage_pings (browser_id,day)
  select lpad(to_hex(n),32,'0'), date '2000-01-01' from generate_series(1,1100) n;

set role anon;
do $$
begin
  begin
    perform public.admin_query('select * from usage_pings');
    raise exception 'Anonymous SQL must be denied';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.admin_raw_page('usage_pings',0);
    raise exception 'Anonymous raw reads must be denied';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

set role authenticated;
do $$
declare
  input text;
  answer jsonb;
begin
  for i in 2..3 loop
    perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000' || i,false);
    begin
      perform public.admin_query('select * from usage_pings');
      raise exception 'Wrong or unconfirmed account must not run SQL';
    exception when insufficient_privilege then null;
    end;
    begin
      perform public.admin_raw_page('usage_pings',0);
      raise exception 'Wrong or unconfirmed account must not read raw data';
    exception when insufficient_privilege then null;
    end;
  end loop;

  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
  if jsonb_array_length(public.admin_raw_page('usage_pings',0)) <> 51 or
     public.admin_raw_page('usage_pings',0)->50 is distinct from public.admin_raw_page('usage_pings',50)->0 or
     (public.admin_raw_page('usage_pings',0)->0->>'day')::date <= date '2000-01-01' or
     public.admin_raw_page('admin_history',0)->0->>'id' is distinct from '1' then
    raise exception 'Raw ordering, page boundary or history lookup failed';
  end if;
  answer := public.admin_query(' SELECT day, browser_id FROM public.usage_pings WHERE day >= ''2000-01-01'' ORDER BY day DESC LIMIT 2; ');
  if answer->'columns' <> '["day","browser_id"]'::jsonb or jsonb_array_length(answer->'rows') <> 2 or
     jsonb_array_length(public.admin_query('select * from usage_pings limit 999999999')->'rows') <> 1000 or
     public.admin_query('select snapshot from admin_history where id = 1')->'rows'->0->'snapshot'->'current'->>'archive' is distinct from '7' then
    raise exception 'Owner query, projection order or row cap failed';
  end if;
  foreach input in array array[
    'insert into usage_pings values (null,null,null)', 'update usage_pings set day = current_date',
    'delete from usage_pings', 'drop table usage_pings', 'select * from usage_pings; select * from admin_history',
    'select * from auth.users', 'select * from usage_owners', 'select pg_sleep(1) from usage_pings',
    'select * from usage_pings for update', 'select * into other from usage_pings',
    'select * from usage_pings where day = ''2000-02-30''', 'select * from usage_pings where day = 0',
    'select password from usage_pings', 'select * from usage_pings order by snapshot',
    'select * from admin_history where snapshot = ''example''', 'select day, day from usage_pings',
    'select * from usage_pings; -- comment', 'select * from usage_pings union select * from auth.users'
  ] loop
    begin
      perform public.admin_query(input);
      raise exception 'Unexpectedly accepted: %', input;
    exception when invalid_parameter_value then null;
    end;
  end loop;
  begin
    perform public.admin_raw_page('usage_owners',0);
    raise exception 'Owner allowlist must not be browsable';
  exception when invalid_parameter_value then null;
  end;
end $$;
reset role;
select 'Admin raw pagination, owner-only RPCs, SQL subset, write denial and row cap passed' as result;
