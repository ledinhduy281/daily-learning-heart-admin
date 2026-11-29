begin;

create table if not exists public.usage_pings (
  browser_id text not null check (browser_id ~ '^[0-9a-f]{32}$'),
  day date not null,
  first_seen timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (browser_id, day)
);
create index if not exists usage_pings_day_idx on public.usage_pings (day);

create table if not exists public.usage_owners (
  email text primary key check (email = pg_catalog.lower(email))
);
insert into public.usage_owners (email) values ('ledinhduy1st@gmail.com') on conflict do nothing;

alter table public.usage_pings enable row level security;
alter table public.usage_owners enable row level security;
revoke all on public.usage_pings, public.usage_owners from public, anon, authenticated;

create or replace function public.record_ping(browser_id text, day date)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  if browser_id is null or not (browser_id ~ '^[0-9a-f]{32}$') or day is null
     or day <> (pg_catalog.statement_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date then
    raise exception 'Invalid browser ID or Vietnam date' using errcode = '22023';
  end if;
  insert into public.usage_pings (browser_id, day) values ($1, $2) on conflict do nothing;
  return pg_catalog.jsonb_build_object('ok', true);
end
$$;
revoke all on function public.record_ping(text,date) from public, anon, authenticated;
grant execute on function public.record_ping(text,date) to anon;

create or replace function public.usage_daily()
returns table (date date, dau bigint, wau bigint, mau bigint, fresh bigint, "returning" bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare
  today date := (pg_catalog.statement_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  if not exists (
    select 1 from auth.users as u
    join public.usage_owners as o on o.email = pg_catalog.lower(u.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null
  ) then
    raise exception 'Owner access required' using errcode = '42501';
  end if;
  return query
    with first_sample as (
      select min(p.day) as day from public.usage_pings as p
    ), dates as (
      select today - n as day from pg_catalog.generate_series(0,29) as series(n)
      where today - n >= (select f.day from first_sample as f)
    ), recent as materialized (
      select p.browser_id, p.day from public.usage_pings as p where p.day between today - 58 and today
    ), browsers as (
      select distinct on (p.browser_id) p.browser_id,
        (select min(f.day) from public.usage_pings as f where f.browser_id = p.browser_id) as first_day
      from recent as p
      order by p.browser_id
    )
    select d.day,
      count(distinct p.browser_id) filter (where p.day = d.day),
      count(distinct p.browser_id) filter (where p.day >= d.day - 6),
      count(distinct p.browser_id),
      count(distinct p.browser_id) filter (where p.day = d.day and b.first_day = d.day),
      count(distinct p.browser_id) filter (where p.day = d.day and b.first_day < d.day)
    from dates as d
    left join recent as p on p.day between d.day - 29 and d.day
    left join browsers as b on b.browser_id = p.browser_id
    group by d.day
    order by d.day;
end
$$;
revoke all on function public.usage_daily() from public, anon, authenticated;
grant execute on function public.usage_daily() to authenticated;

commit;
