\set ON_ERROR_STOP on
create role anon;
create role authenticated;
create schema auth;
create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable
  as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
\ir ../supabase/schema.sql

insert into auth.users values
  ('00000000-0000-0000-0000-000000000001','ledinhduy1st@gmail.com',now()),
  ('00000000-0000-0000-0000-000000000002','someone@example.com',now()),
  ('00000000-0000-0000-0000-000000000003','ledinhduy1st@gmail.com',null);

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
set role authenticated;
do $$
begin
  if exists (select 1 from public.usage_daily()) then
    raise exception 'Empty usage must not produce fabricated dates';
  end if;
end $$;
reset role;

set role anon;
do $$
declare
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  if public.record_ping(repeat('a',32),today) <> '{"ok":true}'::jsonb or
     public.record_ping(repeat('a',32),today) <> '{"ok":true}'::jsonb then
    raise exception 'Repeated pings must succeed';
  end if;
  begin
    perform public.record_ping(repeat('f',32),today-1);
    raise exception 'Stale dates must be rejected';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.record_ping('not-an-id',today);
    raise exception 'Invalid IDs must be rejected';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform * from public.usage_daily();
    raise exception 'Anon must not execute usage_daily';
  exception when insufficient_privilege then null;
  end;
  begin
    perform * from public.usage_pings;
    raise exception 'Anon must not read raw pings';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

insert into public.usage_pings (browser_id, day)
select repeat(letter,32), (now() at time zone 'Asia/Ho_Chi_Minh')::date - age
from (values ('b',0),('b',2),('c',8),('d',35),('e',5)) as events(letter,age);
do $$
begin
  if (select count(*) from public.usage_pings where browser_id = repeat('a',32)) <> 1 then
    raise exception 'Duplicate ping stored';
  end if;
end $$;

set role authenticated;
do $$
declare
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  totals record;
begin
  select * into strict totals from public.usage_daily() u where u.date = today;
  if (totals.dau,totals.wau,totals.mau,totals.fresh,totals."returning") <> (2,3,4,1,1) then
    raise exception 'Unexpected daily totals: %', totals;
  end if;
  if (select count(*) from public.usage_daily()) <> 30 then
    raise exception 'Expected complete rolling window after collection begins';
  end if;
  select * into strict totals from public.usage_daily() u where u.date = today - 1;
  if totals.dau <> 0 or totals.wau <> 2 then
    raise exception 'Expected zero DAU and two weekly browsers on inactive date';
  end if;
  begin
    perform * from public.usage_pings;
    raise exception 'Owner JWT must not read raw pings';
  exception when insufficient_privilege then null;
  end;
  for i in 2..3 loop
    perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000' || i,false);
    begin
      perform * from public.usage_daily();
      raise exception 'Wrong or unconfirmed account must be denied';
    exception when insufficient_privilege then null;
    end;
  end loop;
end $$;
reset role;
select 'Supabase usage roles, idempotency and aggregates passed' as result;
