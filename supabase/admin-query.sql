begin;

create index if not exists usage_pings_admin_page_idx
  on public.usage_pings (day desc, first_seen desc, browser_id desc);

create or replace function public.admin_raw_page(table_name text, page_offset integer)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin_owner() then
    raise exception 'Owner access required' using errcode = '42501';
  end if;
  if page_offset is null or page_offset < 0 then
    raise exception 'Invalid page offset' using errcode = '22023';
  end if;
  if table_name = 'admin_history' then
    return coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(r)) from (
      select id, snapshot from public.admin_history order by id desc limit 51 offset page_offset
    ) r), '[]'::jsonb);
  elsif table_name = 'usage_pings' then
    return coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(r)) from (
      select browser_id, day, first_seen from public.usage_pings
      order by day desc, first_seen desc, browser_id desc limit 51 offset page_offset
    ) r), '[]'::jsonb);
  end if;
  raise exception 'Table not available' using errcode = '22023';
end;
$$;

create or replace function public.admin_query(sql text)
returns jsonb
language plpgsql stable security definer set search_path = ''
set statement_timeout = '5s'
as $query$
declare
  parts text[];
  table_id text;
  allowed text[];
  cols text[] := array[]::text[];
  col text;
  condition text := '';
  ordering text := '';
  row_cap integer;
  found_rows jsonb;
begin
  if not public.is_admin_owner() then
    raise exception 'Owner access required' using errcode = '42501';
  end if;
  if sql is null or pg_catalog.length(sql) > 2000 then
    raise exception 'Unsupported SELECT' using errcode = '22023';
  end if;
  parts := pg_catalog.regexp_match(sql,
    $pattern$^\s*select\s+(\*|[a-z_]+(?:\s*,\s*[a-z_]+)*)\s+from\s+(?:public\.)?(admin_history|usage_pings)(?:\s+where\s+([a-z_]+)\s*(<=|>=|<>|=|<|>)\s*(?:'([a-z0-9-]+)'|([0-9]+)))?(?:\s+order\s+by\s+([a-z_]+)(?:\s+(asc|desc))?)?(?:\s+limit\s+([0-9]{1,9}))?\s*;?\s*$$pattern$, 'i');
  if parts is null then
    raise exception 'Unsupported SELECT' using errcode = '22023';
  end if;
  table_id := pg_catalog.lower(parts[2]);
  allowed := case table_id when 'usage_pings' then array['browser_id','day','first_seen'] else array['id','snapshot'] end;
  foreach col in array case when parts[1] = '*' then allowed
      else pg_catalog.regexp_split_to_array(pg_catalog.lower(parts[1]), '\s*,\s*') end loop
    if not col = any(allowed) or pg_catalog.quote_ident(col) = any(cols) then
      raise exception 'Unknown or repeated column' using errcode = '22023';
    end if;
    cols := pg_catalog.array_append(cols, pg_catalog.quote_ident(col));
  end loop;
  if parts[3] is not null then
    col := pg_catalog.lower(parts[3]);
    if not col = any(allowed) or col in ('snapshot','first_seen') or
       (col = 'id' and coalesce(parts[6],'') !~ '^[0-9]{1,9}$') or
       (col = 'day' and not pg_catalog.pg_input_is_valid(coalesce(parts[5],''),'date')) or
       (col = 'day' and coalesce(parts[5],'') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') or
       (col = 'browser_id' and coalesce(parts[5],'') !~ '^[a-f0-9]{32}$') then
      raise exception 'Invalid filter column or value' using errcode = '22023';
    end if;
    condition := pg_catalog.format(' where %I %s %L',col,parts[4],coalesce(parts[5],parts[6]));
  end if;
  if parts[7] is not null then
    col := pg_catalog.lower(parts[7]);
    if not col = any(allowed) or col = 'snapshot' then
      raise exception 'Invalid sort column' using errcode = '22023';
    end if;
    ordering := pg_catalog.format(' order by %I %s',col,case when pg_catalog.lower(parts[8]) = 'desc' then 'desc' else 'asc' end);
  end if;
  row_cap := least(coalesce(parts[9]::integer, 1000), 1000);
  execute pg_catalog.format(
    'select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(r)), ''[]''::jsonb) from (select %s from public.%I%s%s limit %s) r',
    pg_catalog.array_to_string(cols,','),table_id,condition,ordering,row_cap
  ) into found_rows;
  return pg_catalog.jsonb_build_object('columns',cols,'rows',found_rows);
end;
$query$;

revoke all on function public.admin_raw_page(text,integer), public.admin_query(text) from public, anon, authenticated;
grant execute on function public.admin_raw_page(text,integer), public.admin_query(text) to authenticated;

commit;
