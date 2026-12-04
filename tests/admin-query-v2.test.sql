\set ON_ERROR_STOP on
\ir admin-query.test.sql

create schema config_fixture;
create table config_fixture.settings (value text);
insert into config_fixture.settings values ('synthetic-only');
create type public.fixture_kind as enum ('ok');
create function public.fixture_cast(integer) returns public.fixture_kind
  language sql immutable as $$ select 'ok'::public.fixture_kind $$;
create cast (integer as public.fixture_kind) with function public.fixture_cast(integer);
revoke execute on function public.fixture_cast(integer) from public;
grant execute on function public.fixture_cast(integer) to authenticated;
create function public.supabase_default_fixture() returns integer
  language sql immutable as $$ select 7 $$;

\ir ../supabase/admin-query-v2.sql
\ir ../supabase/admin-query-v2.sql

set role admin_reader;
do $$
begin
  if has_schema_privilege(current_user,'public','CREATE')
    or has_schema_privilege(current_user,'config_fixture','USAGE')
    or has_schema_privilege(current_user,'auth','USAGE')
    or has_table_privilege(current_user,'public.usage_owners','SELECT')
    or has_function_privilege(current_user,'public.fixture_cast(integer)','EXECUTE')
    or has_function_privilege('service_role','public.admin_query(text)','EXECUTE')
    or exists (select 1 from pg_class where relowner = current_user::regrole)
    or exists (select 1 from pg_namespace where nspowner = current_user::regrole)
    or (select array_agg(p.oid::regprocedure::text) from pg_proc p where proowner = current_user::regrole)
        is distinct from array['admin_query(text)'] then
    raise exception 'Reader has unexpected privileges or ownership';
  end if;
  begin
    create table public.reader_must_not_create(id integer);
    raise exception 'Reader can create tables';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

set role admin_reader;
do $$
begin
  if has_function_privilege(current_user,'public.supabase_default_fixture()','EXECUTE') then
    raise exception 'PUBLIC function grant was not removed from admin_reader';
  end if;
end $$;
reset role;

set role anon;
do $$
begin
  perform public.admin_query('select * from usage_pings');
  raise exception 'Anonymous call accepted';
exception when insufficient_privilege then null;
end $$;
reset role;

set role authenticated;
begin read only;
do $$
declare
  stmt text;
  result jsonb;
begin
  for i in 2..3 loop
    perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000' || i,true);
    begin
      perform public.admin_query('select * from usage_pings');
      raise exception 'Wrong or unconfirmed account accepted';
    exception when insufficient_privilege then null;
    end;
  end loop;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
  result := public.admin_query($sql$
    WITH daily AS (
      SELECT day, count(*) AS pings
      FROM public.usage_pings WHERE day >= DATE '2000-01-01'
      GROUP BY day
    )
    SELECT a.day AS day, CAST(a.pings AS integer) AS pings,
           row_number() OVER (ORDER BY a.day) AS seq_no
    FROM daily a JOIN daily b ON a.day = b.day
    WHERE EXISTS (SELECT 1 FROM public.admin_history WHERE id = 1)
    ORDER BY a.day; /* end */
  $sql$);
  if result->'columns' is distinct from '["day","pings","seq_no"]'::jsonb
    or result->'rows'->0 is distinct from '{"day":"2000-01-01","pings":1100,"seq_no":1}'::jsonb then
    raise exception 'Advanced SELECT produced unexpected output: %', result;
  end if;
  if public.admin_query($sql$
     select array[1,2]::int[] as n, E'it\'s; -- text' as literal, 1::double precision as precise
     /* nested /* ignored */ comment */
  $sql$)->'rows'->0 is distinct from jsonb_build_object('n',array[1,2],'literal','it''s; -- text','precise',1)
     or public.admin_query('select value as n from generate_series(1, 2) as value')->'rows'
         is distinct from '[{"n":1},{"n":2}]'::jsonb
     or public.admin_query('select day from usage_pings where false')
         is distinct from '{"columns":[],"rows":[],"truncated":false}'::jsonb then
    raise exception 'Built-in types, strings, comments, SRFs or empty results failed';
  end if;
  result := public.admin_query('select day, browser_id from usage_pings order by day, browser_id');
  if jsonb_array_length(result->'rows') <> 1000 or result->'truncated' is distinct from 'true'::jsonb or
    public.admin_query('select id from admin_history')->'truncated' is distinct from 'false'::jsonb then
    raise exception 'Incorrect row cap or truncation';
  end if;
  if jsonb_array_length(public.admin_raw_page('usage_pings',0)) <> 51 then
    raise exception 'Raw page regression';
  end if;
  if public.admin_query('select 7 as q, 8 as other')->'rows' is distinct from '[{"q":7,"other":8}]'::jsonb then
    raise exception 'Result column shadows the wrapper alias';
  end if;
  if public.admin_query('with r(a,b) as (select 1,2), t(c,d) as not materialized (select a,b from r) select c,d from t')->'rows'
       is distinct from '[{"c":1,"d":2}]'::jsonb or
     public.admin_query('select s.a, t.b from (select 1) as s(a) cross join (select 2) t(b)')->'rows'
       is distinct from '[{"a":1,"b":2}]'::jsonb then
    raise exception 'CTE or derived-table column alias list failed';
  end if;

  foreach stmt in array array[
    'insert into usage_pings values (null,null,null)', 'update usage_pings set day = current_date', 'delete from usage_pings',
    'drop table usage_pings', 'with a as (delete from usage_pings returning *) select * from a',
    'select * from usage_pings; select id from admin_history', 'select * from usage_pings for update',
    'select * into other from usage_pings', 'set role postgres', 'select * from auth.users', 'select * from usage_owners',
    'select * from config_fixture.settings', 'select * from pg_settings', 'select * from "pg_settings"',
    'select pg_read_file(''fixture'')', 'select pg_ls_dir(''fixture'')', 'select lo_get(1)', 'select lo_create(0)',
    'select dblink(''fixture'', ''select 1'')', 'select query_to_xml(''select 1'', true, false, '''')',
    'select pg_sleep(20)', 'select encode(null, ''hex'')', 'select * from usage_pings, quote_ident(browser_id)',
    'select * from usage_pings, lateral quote_ident(browser_id)',
    'with t(a) as (select 1) select * from t, quote_ident(a)',
    'select current_setting(''app.fixture'')', 'select set_config(''app.fixture'', ''x'', true)',
    'with x as (select current_setting(''app.fixture'')) select * from x',
    'select row_number() over (order by encode(null, ''hex'')) from usage_pings',
    'select day from usage_pings order by encode(null, ''hex'')',
    'select "encode"(null, ''hex'')', 'select $content$unsafe$content$', 'select U&''x''',
    'select CAST(1 AS public.fixture_kind)', 'select 1::public.fixture_kind', 'select public.fixture_kind ''ok''',
    'select regclass ''x''', 'select ''x''::regclass', 'select cast(''x'' as regclass)', 'select oid ''1''',
    'select 1) union select (2', 'select /* unterminated', 'select day,day from usage_pings',
    'select 1_000', 'select 1.2_3', 'select 1e1_0',
    'with t(a) as (select encode(null,''hex'')) select a from t',
    'select s.a from (select encode(null,''hex'')) as s(a)',
    'select distinct on (day) quote_ident(browser_id) from usage_pings'
  ] loop
    begin
      perform public.admin_query(stmt);
      raise exception 'Unexpectedly accepted: %', stmt;
    exception when invalid_parameter_value or insufficient_privilege then null;
    end;
  end loop;
end $$;
rollback;

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
do $$
begin
  perform public.admin_query('select 1');
  raise exception 'Read-write transaction accepted';
exception when read_only_sql_transaction then null;
end $$;
reset role;
select 'Admin SQL v2 grammar, row cap, read-only mode, role isolation and rejections passed' as result;
