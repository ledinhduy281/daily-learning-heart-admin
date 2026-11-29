begin;

create table if not exists public.admin_history (
  id integer primary key check (id = 1),
  snapshot jsonb not null check (pg_catalog.jsonb_typeof(snapshot) = 'object')
);
alter table public.admin_history enable row level security;
revoke all on public.admin_history from public, anon, authenticated, service_role;
grant select on public.admin_history to authenticated;
grant select, insert, update on public.admin_history to service_role;

create or replace function public.is_admin_owner()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from auth.users as u
    join public.usage_owners as o on o.email = pg_catalog.lower(u.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null
  )
$$;
revoke all on function public.is_admin_owner() from public, anon, authenticated;
grant execute on function public.is_admin_owner() to authenticated;

drop policy if exists admin_owner_read on public.admin_history;
create policy admin_owner_read on public.admin_history
  for select to authenticated using ((select public.is_admin_owner()));

create or replace function public.admin_snapshot()
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
begin
  if not public.is_admin_owner() then
    raise exception 'Owner access required' using errcode = '42501';
  end if;
  return (select h.snapshot from public.admin_history as h where h.id = 1);
end
$$;
revoke all on function public.admin_snapshot() from public, anon, authenticated;
grant execute on function public.admin_snapshot() to authenticated;

commit;
