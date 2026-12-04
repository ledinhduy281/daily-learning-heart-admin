begin;

do $$
begin
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'admin_reader') then
    create role admin_reader nologin noinherit;
  end if;
  if exists (
    select 1 from pg_catalog.pg_roles
    where rolname = 'admin_reader' and
      (rolsuper or rolcreaterole or rolcreatedb or rolcanlogin or rolinherit or rolreplication or rolbypassrls)
  ) or exists (
    select 1 from pg_catalog.pg_auth_members where member = 'admin_reader'::regrole
  ) then
    raise exception 'admin_reader must be an isolated NOLOGIN role';
  end if;
end
$$;

grant admin_reader to current_user with inherit true, set true;
grant usage, create on schema public to admin_reader;
grant select on public.admin_history, public.usage_pings to admin_reader;
revoke execute on all functions in schema public from admin_reader;
grant execute on function public.is_admin_owner(), public.admin_query(text) to admin_reader;

drop policy if exists admin_reader_select on public.admin_history;
create policy admin_reader_select on public.admin_history for select to admin_reader using (true);
drop policy if exists admin_reader_select on public.usage_pings;
create policy admin_reader_select on public.usage_pings for select to admin_reader using (true);

create or replace function public.admin_select_text(input text) returns text
language plpgsql stable set search_path = '' set standard_conforming_strings = on
as $lexer$
declare
  tail text := input;
  tokens text[] := array[]::text[];
  kinds text[] := array[]::text[];
  depth integer := 0;
  comment_depth integer;
  quoted text;
  word text;
  i integer;
  j integer;
  k integer;
  n integer;
  type_start integer;
  type_end integer;
  type_name text;
  alias_end integer;
  alias_prev integer;
  derived_open integer;
  open_at integer[] := array[]::integer[];
  closing_to_open integer[] := array[]::integer[];
  type_ends integer[] := array[]::integer[];
  cast_depth integer[] := array[]::integer[];
  type_names constant text[] := array['smallint','int','integer','bigint','numeric','decimal','real','double precision',
    'text','varchar','boolean','date','time','timestamp','timestamptz','interval','json','jsonb','uuid'];
  call_names constant text[] := array[
    'count','sum','avg','min','max','array_agg','string_agg','jsonb_agg','bool_and','bool_or','percentile_cont','percentile_disc',
    'row_number','rank','dense_rank','lag','lead','first_value','last_value','ntile',
    'date_trunc','extract','date_part','now','to_char','age','make_date',
    'jsonb_array_elements','jsonb_each','jsonb_extract_path','jsonb_extract_path_text','jsonb_typeof','jsonb_array_length',
    'lower','upper','length','substring','coalesce','nullif','greatest','least','round','abs','floor','ceil','generate_series'
  ];
  syntax_parens constant text[] := array['as','in','exists','any','all','over','filter','values','cast','select','distinct',
    'from','join','lateral','on','using','where','having','not','and','or','by','when','then','else','between','group','within',
    'union','intersect','except','limit','offset','fetch','rows','row','materialized'];
begin
  if input is null or pg_catalog.length(input) > 12000 then
    raise exception 'Expected one supported SELECT' using errcode = '22023';
  end if;
  while tail <> '' loop
    word := substring(tail from $re$^[[:space:]]+$re$);
    if word is not null then
      null;
    elsif left(tail,2) = '--' then
      word := substring(tail from $re$^--[^\r\n]*$re$);
    elsif left(tail,2) = '/*' then
      depth := 2;
      comment_depth := 1;
      while comment_depth > 0 and depth < length(tail) loop
        if substr(tail,depth+1,2) = '/*' then
          comment_depth := comment_depth + 1;
          depth := depth + 2;
        elsif substr(tail,depth+1,2) = '*/' then
          comment_depth := comment_depth - 1;
          depth := depth + 2;
        else
          depth := depth + 1;
        end if;
      end loop;
      if comment_depth <> 0 then
        raise exception 'Unterminated comment' using errcode = '22023';
      end if;
      word := left(tail,depth);
    else
      quoted := substring(tail from $re$^(?:[eE]'(?:''|\\.|[^'\\])*'|'(?:''|[^'])*')$re$);
      if quoted is not null then
        word := quoted;
        kinds := array_append(kinds,'literal');
      else
        word := substring(tail collate "C" from $re$^[A-Za-z_][A-Za-z_0-9]*$re$);
        if word is not null then
          kinds := array_append(kinds,'word');
        else
          word := substring(tail collate "C" from $re$^(?:[0-9]+(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?|\.[0-9]+(?:[eE][+-]?[0-9]+)?)$re$);
          if word is not null then
            if substr(tail,length(word)+1,1) collate "C" ~ '[A-Za-z_]' then
              raise exception 'Unsupported numeric literal' using errcode = '22023';
            end if;
            kinds := array_append(kinds,'number');
          else
            word := substring(tail from $re$^(?:::|->>|#>>|->|#>|<=|>=|<>|!=|\|\||@>|<@|\?\||\?&|[?+*/%=<>~.,;:\[\]()-])$re$);
            if word is null then
              raise exception 'Unsupported SQL token' using errcode = '22023';
            end if;
            kinds := array_append(kinds,'symbol');
          end if;
        end if;
      end if;
      tokens := array_append(tokens,case when quoted is null then lower(word collate "C") else word end);
    end if;
    tail := substr(tail,length(word)+1);
  end loop;

  n := cardinality(tokens);
  if tokens[n] = ';' then n := n-1; end if;
  if n = 0 or tokens[1] not in ('select','with') then
    raise exception 'Expected one SELECT' using errcode = '22023';
  end if;
  depth := 0;
  for i in 1..n loop
    word := tokens[i];
    if kinds[i] = 'word' then
      if word like 'pg\_%' escape '\' or word like 'lo\_%' escape '\' or word = any (array[
        'auth','storage','extensions','vault','graphql','graphql_public','realtime','supabase_functions','information_schema',
        'current_setting','set_config','operator','set','into','copy','call','do','tablesample',
        'insert','update','delete','merge','truncate','alter','create','drop','grant','revoke','lock','reset'
      ]) then
        raise exception 'Unsupported SQL keyword or identifier' using errcode = '22023';
      end if;
      if tokens[i+1] = '(' and (
        tokens[i-1] = '.' or not (word = any(call_names) or word = any(syntax_parens))
      ) then
        alias_end := i+2;
        while kinds[alias_end] = 'word' and tokens[alias_end+1] = ',' loop
          alias_end := alias_end+2;
        end loop;
        alias_prev := case when tokens[i-1] = 'as' then i-2 else i-1 end;
        derived_open := closing_to_open[alias_prev];
        if coalesce(kinds[alias_end],'') <> 'word' or coalesce(tokens[alias_end+1],'') <> ')' or
           not coalesce(
             (tokens[derived_open-1] in ('from','join','lateral') and
              tokens[derived_open+1] in ('select','with','values')) or
             (tokens[i-1] in ('with','recursive',',') and tokens[alias_end+2] = 'as' and (
               tokens[alias_end+3] = '(' or
               (tokens[alias_end+3] = 'materialized' and tokens[alias_end+4] = '(') or
               (tokens[alias_end+3] = 'not' and tokens[alias_end+4] = 'materialized' and tokens[alias_end+5] = '(')
             )),false
           ) then
          raise exception 'Unsupported SQL function or syntax' using errcode = '22023';
        end if;
      end if;
      if tokens[i+1] = '.' and (
        tokens[i+3] = '.' or
        (word = 'public' and coalesce(tokens[i+2],'') not in ('admin_history','usage_pings')) or
        (word <> 'public' and exists (select 1 from pg_namespace where nspname = word))
      ) then
        raise exception 'Unsupported schema qualification' using errcode = '22023';
      end if;
    end if;
    if word = '(' then
      depth := depth+1;
      open_at[depth] := i;
      if tokens[i-1] = 'cast' then cast_depth := array_append(cast_depth,depth); end if;
    elsif word = ')' then
      if depth < 1 then
        raise exception 'Unbalanced SQL parentheses' using errcode = '22023';
      end if;
      closing_to_open[i] := open_at[depth];
      if depth = any(cast_depth) then cast_depth := array_remove(cast_depth,depth); end if;
      depth := depth-1;
    elsif word in (';', ':') then
      raise exception 'Expected one SELECT' using errcode = '22023';
    end if;

    if word = '::' or (word = 'as' and depth = any(cast_depth)) then
      type_start := i+1;
      type_end := type_start;
      type_name := tokens[type_start];
      if type_name = 'double' and tokens[type_start+1] = 'precision' then
        type_name := 'double precision';
        type_end := type_start+1;
      end if;
      if tokens[type_end+1] = '[' and tokens[type_end+2] = ']' then
        type_end := type_end+2;
      end if;
      if coalesce(type_name,'') <> all(type_names) or
         coalesce(tokens[type_end+1],'') in ('.','[','(','with','without') or
         (word = 'as' and coalesce(tokens[type_end+1],'') <> ')') then
        raise exception 'Unsupported cast type' using errcode = '22023';
      end if;
      type_ends := array_append(type_ends,type_end);
    elsif kinds[i] = 'literal' and i > 1 and not (i-1 = any(type_ends)) then
      j := i-1;
      if tokens[j] = ']' and tokens[j-1] = '[' then j := j-2; end if;
      if kinds[j] = 'word' then
        k := case when tokens[j] = 'precision' and tokens[j-1] = 'double' then j-1 else j end;
        type_name := array_to_string(tokens[k:j],' ');
        if type_name <> all(type_names) and type_name <> all(array['select','then','else','when','and','or','not','like','ilike','between','escape','by','distinct','from','symmetric','asymmetric','zone']) or
           (tokens[k-1] = '.' or coalesce(tokens[k-1],'') in ('with','without') and type_name in ('time','timestamp')) then
          raise exception 'Unsupported literal type' using errcode = '22023';
        end if;
      end if;
    end if;
  end loop;
  if depth <> 0 then
    raise exception 'Unbalanced SQL parentheses' using errcode = '22023';
  end if;
  return array_to_string(tokens[1:n],' ');
end
$lexer$;

revoke all on function public.admin_select_text(text) from public, anon, authenticated, service_role;
grant execute on function public.admin_select_text(text) to admin_reader;

create or replace function public.admin_query(sql text) returns jsonb
language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp
set standard_conforming_strings = on
set statement_timeout = '5s'
as $query$
declare
  statement text;
  result jsonb;
begin
  if not public.is_admin_owner() then
    raise exception 'Owner access required' using errcode = '42501';
  end if;
  if current_setting('transaction_read_only') <> 'on' then
    raise exception 'A read-only transaction is required' using errcode = '25006';
  end if;
  statement := public.admin_select_text(sql);
  execute 'with bounded as materialized (
    select row_to_json(q.*) as value, row_number() over () as n from (' || statement || ') q limit 1001
  ), headers as (
    select coalesce(jsonb_agg(header.key order by header.n), ''[]''::jsonb) as columns
    from bounded b cross join lateral json_object_keys(b.value) with ordinality header(key,n) where b.n = 1
  )
  select jsonb_build_object(''columns'', (select columns from headers),
    ''rows'', coalesce(jsonb_agg(value order by n) filter (where n <= 1000), ''[]''::jsonb),
    ''truncated'', count(*) > 1000) from bounded' into result;
  if exists (select 1 from jsonb_array_elements_text(result->'columns') as c(name)
             group by c.name having count(*) > 1) then
    raise exception 'Use distinct column labels' using errcode = '22023';
  end if;
  return result;
end
$query$;

revoke all on function public.admin_query(text) from public, anon, authenticated, service_role;
grant execute on function public.admin_query(text) to authenticated;
alter function public.admin_query(text) owner to admin_reader;
revoke create on schema public from admin_reader;

do $$
begin
  if pg_catalog.has_schema_privilege('admin_reader','public','CREATE') or exists (
    select 1 from pg_catalog.pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.oid not in ('public.admin_query(text)'::regprocedure,'public.admin_select_text(text)'::regprocedure,'public.is_admin_owner()'::regprocedure)
      and pg_catalog.has_function_privilege('admin_reader',p.oid,'EXECUTE')
  ) or exists (
    select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname not in ('pg_catalog','information_schema') and c.relkind in ('r','p','v','m','f','S')
      and c.oid not in ('public.admin_history'::regclass,'public.usage_pings'::regclass)
      and pg_catalog.has_schema_privilege('admin_reader',n.oid,'USAGE')
      and (case when c.relkind = 'S' then pg_catalog.has_sequence_privilege('admin_reader',c.oid,'SELECT,USAGE')
                else pg_catalog.has_any_column_privilege('admin_reader',c.oid,'SELECT') end)
  ) then
    raise exception 'admin_reader has unexpected public privileges; review PUBLIC grants before applying this migration';
  end if;
end
$$;

notify pgrst, 'reload schema';
commit;
