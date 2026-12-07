begin;

create table if not exists public.lesson_votes (
  browser_id text not null check (browser_id collate "C" ~ '^[0-9a-f]{32}$'),
  lesson_id text not null check (lesson_id collate "C" ~ '^[a-zA-Z0-9_-]{1,128}$'),
  vote smallint not null check (vote in (-1,1)),
  updated_at timestamptz not null default now(),
  primary key (browser_id,lesson_id)
);
create table if not exists public.feedback_reports (
  id bigint generated always as identity primary key,
  browser_id text not null check (browser_id collate "C" ~ '^[0-9a-f]{32}$'),
  lesson_id text not null check (lesson_id collate "C" ~ '^[a-zA-Z0-9_-]{1,128}$'),
  reason text not null check (reason in ('accuracy','coverage','display','product')),
  message text not null check (char_length(message) between 1 and 2000),
  lang text not null check (lang in ('vi','en')),
  created_at timestamptz not null default now(),
  status text not null default 'new' check (status in ('new','read','done'))
);
create table if not exists public.usage_events (
  id bigint generated always as identity primary key,
  browser_id text not null check (browser_id collate "C" ~ '^[0-9a-f]{32}$'),
  day date not null,
  event text not null check (event in ('lesson_open','bookmark','tab_open','evidence_open','search',
    'quiz_start','quiz_answer','quiz_set_open','quiz_set_completed','chat_open','chat_question','lang_switch','dark_mode')),
  lesson_id text check (lesson_id collate "C" ~ '^[a-zA-Z0-9_-]{1,128}$'),
  pillar smallint check (pillar between 1 and 10),
  tab text check (tab in ('home','quiz')),
  value smallint not null default 1 check (value in (0,1)),
  created_at timestamptz not null default now()
);
create table if not exists public.feedback_daily_quota (
  browser_id text not null, day date not null, kind text not null, count integer not null,
  primary key (browser_id,day,kind)
);
create table if not exists public.vote_daily_activity (
  day date primary key, likes integer not null default 0, dislikes integer not null default 0
);

create index if not exists lesson_votes_updated_idx on public.lesson_votes (updated_at desc,browser_id,lesson_id);
create index if not exists lesson_votes_lesson_idx on public.lesson_votes (lesson_id);
create index if not exists feedback_reports_filter_idx on public.feedback_reports (status,reason,id desc);
create index if not exists usage_events_day_idx on public.usage_events (day desc,id desc);

alter table public.lesson_votes enable row level security;
alter table public.feedback_reports enable row level security;
alter table public.usage_events enable row level security;
alter table public.feedback_daily_quota enable row level security;
alter table public.vote_daily_activity enable row level security;
revoke all on public.lesson_votes, public.feedback_reports, public.usage_events,
  public.feedback_daily_quota, public.vote_daily_activity from public, anon, authenticated, admin_reader;
revoke all on sequence public.feedback_reports_id_seq, public.usage_events_id_seq from public, anon, authenticated, admin_reader;
grant select on public.lesson_votes, public.feedback_reports, public.usage_events to admin_reader;
drop policy if exists admin_reader_select on public.lesson_votes;
create policy admin_reader_select on public.lesson_votes for select to admin_reader using (true);
drop policy if exists admin_reader_select on public.feedback_reports;
create policy admin_reader_select on public.feedback_reports for select to admin_reader using (true);
drop policy if exists admin_reader_select on public.usage_events;
create policy admin_reader_select on public.usage_events for select to admin_reader using (true);

create or replace function public.feedback_consume_quota(p_browser_id text,p_day date,p_kind text,p_count integer,p_limit integer)
returns void language plpgsql volatile security invoker set search_path = '' as $$
begin
  if p_browser_id is null or p_browser_id collate "C" !~ '^[0-9a-f]{32}$' then
    raise exception 'Invalid browser ID' using errcode = '22023';
  end if;
  insert into public.feedback_daily_quota as q (browser_id,day,kind,count)
  values (p_browser_id,p_day,p_kind,p_count)
  on conflict (browser_id,day,kind) do update set count = q.count + excluded.count
  where q.count + excluded.count <= p_limit;
  if not found then raise sqlstate 'PT429' using message = 'Daily limit reached'; end if;
end $$;

create or replace function public.record_vote(p_browser_id text,p_lesson_id text,p_vote smallint)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  if p_lesson_id is null or p_lesson_id collate "C" !~ '^[a-zA-Z0-9_-]{1,128}$'
    or p_vote is null or p_vote not in (-1,0,1) then
    raise exception 'Invalid vote' using errcode = '22023';
  end if;
  perform public.feedback_consume_quota(p_browser_id,today,'vote',1,80);
  if p_vote = 0 then
    delete from public.lesson_votes where browser_id = p_browser_id and lesson_id = p_lesson_id;
  else
    insert into public.lesson_votes as v (browser_id,lesson_id,vote) values (p_browser_id,p_lesson_id,p_vote)
    on conflict (browser_id,lesson_id) do update set vote = excluded.vote, updated_at = now()
    where v.vote <> excluded.vote;
    if found then
      insert into public.vote_daily_activity as a (day,likes,dislikes)
      values (today,(p_vote = 1)::integer,(p_vote = -1)::integer)
      on conflict (day) do update set likes = a.likes + excluded.likes, dislikes = a.dislikes + excluded.dislikes;
    end if;
  end if;
  return '{"ok":true}'::jsonb;
end $$;

create or replace function public.submit_feedback(p_browser_id text,p_lesson_id text,p_reason text,p_message text,p_lang text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  if p_lesson_id is null or p_lesson_id collate "C" !~ '^[a-zA-Z0-9_-]{1,128}$'
    or p_reason is null or p_reason not in ('accuracy','coverage','display','product')
    or p_lang is null or p_lang not in ('vi','en')
    or p_message is null or char_length(p_message) > 2000 or p_message !~ '[^[:space:]]' then
    raise exception 'Invalid feedback' using errcode = '22023';
  end if;
  perform public.feedback_consume_quota(p_browser_id,today,'report',1,5);
  insert into public.feedback_reports (browser_id,lesson_id,reason,message,lang)
  values (p_browser_id,p_lesson_id,p_reason,btrim(p_message),p_lang);
  return '{"ok":true}'::jsonb;
end $$;

create or replace function public.record_events(p_browser_id text,p_day date,p_events jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  item jsonb;
  kind text;
  lesson text;
  pillar_id text;
  tab_id text;
  amount text;
begin
  if p_day is null or p_day not between today-1 and today or jsonb_typeof(p_events) is distinct from 'array'
    or octet_length(p_events::text) > 12000 then
    raise exception 'Invalid event batch' using errcode = '22023';
  end if;
  if jsonb_array_length(p_events) not between 1 and 20 then
    raise exception 'Invalid event count' using errcode = '22023';
  end if;
  perform public.feedback_consume_quota(p_browser_id,p_day,'event',jsonb_array_length(p_events),300);
  for item in select value from jsonb_array_elements(p_events) loop
    if jsonb_typeof(item) <> 'object' then raise exception 'Invalid event' using errcode = '22023'; end if;
    kind := item->>'event'; lesson := item->>'lesson_id'; pillar_id := item->>'pillar';
    tab_id := item->>'tab'; amount := coalesce(item->>'value','1');
    if item - array['event','lesson_id','pillar','tab','value'] <> '{}'::jsonb
      or kind is null or kind not in ('lesson_open','bookmark','tab_open','evidence_open','search',
        'quiz_start','quiz_answer','quiz_set_open','quiz_set_completed','chat_open','chat_question','lang_switch','dark_mode')
      or (lesson is not null and lesson collate "C" !~ '^[a-zA-Z0-9_-]{1,128}$')
      or (pillar_id is not null and pillar_id !~ '^([1-9]|10)$')
      or (tab_id is not null and tab_id not in ('home','quiz'))
      or ((kind = 'tab_open') <> (tab_id is not null))
      or ((kind in ('lesson_open','bookmark','quiz_start','quiz_answer','quiz_set_open','quiz_set_completed')) <> (lesson is not null))
      or (pillar_id is not null and lesson is null)
      or amount not in ('0','1') then
      raise exception 'Invalid event' using errcode = '22023';
    end if;
    insert into public.usage_events (browser_id,day,event,lesson_id,pillar,tab,value)
    values (p_browser_id,p_day,kind,lesson,pillar_id::smallint,tab_id,amount::smallint);
  end loop;
  return '{"ok":true}'::jsonb;
end $$;

create or replace function public.admin_feedback_page(p_status text default null,p_reason text default null,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin_owner() then raise insufficient_privilege using message = 'Owner access required'; end if;
  if p_offset is null or p_offset < 0 or (p_status is not null and p_status not in ('new','read','done'))
    or (p_reason is not null and p_reason not in ('accuracy','coverage','display','product')) then
    raise exception 'Invalid filter' using errcode = '22023';
  end if;
  return coalesce((select jsonb_agg(to_jsonb(r) order by r.id desc) from (
    select id,lesson_id,reason,message,lang,created_at,status from public.feedback_reports
    where (p_status is null or status = p_status) and (p_reason is null or reason = p_reason)
    order by id desc limit 51 offset p_offset
  ) r),'[]'::jsonb);
end $$;

create or replace function public.admin_set_feedback_status(p_id bigint,p_status text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.is_admin_owner() then raise insufficient_privilege using message = 'Owner access required'; end if;
  if p_id is null or p_status is null or p_status not in ('new','read','done') then
    raise exception 'Invalid status' using errcode = '22023';
  end if;
  update public.feedback_reports set status = p_status where id = p_id;
  if not found then raise sqlstate 'PT404' using message = 'Report not found'; end if;
  return '{"ok":true}'::jsonb;
end $$;

create or replace function public.admin_feedback_summary()
returns jsonb language plpgsql stable security definer set search_path = '' set statement_timeout = '5s' as $$
declare today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  if not public.is_admin_owner() then raise insufficient_privilege using message = 'Owner access required'; end if;
  return jsonb_build_object(
    'totals',(select jsonb_build_object('likes',count(*) filter (where vote = 1),'dislikes',count(*) filter (where vote = -1))
      from public.lesson_votes),
    'lessons',coalesce((select jsonb_agg(to_jsonb(r) order by likes+dislikes desc,lesson_id) from (
      select lesson_id,count(*) filter (where vote = 1) as likes,count(*) filter (where vote = -1) as dislikes
      from public.lesson_votes group by lesson_id order by count(*) desc,lesson_id limit 100
    ) r),'[]'::jsonb),
    'daily',(select jsonb_agg(jsonb_build_object('day',today-i,'likes',coalesce(a.likes,0),'dislikes',coalesce(a.dislikes,0))
      order by i desc) from generate_series(0,29) i left join public.vote_daily_activity a on a.day = today-i)
  );
end $$;

create or replace function public.admin_behavior_summary()
returns jsonb language plpgsql stable security definer set search_path = '' set statement_timeout = '5s' as $$
declare today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  if not public.is_admin_owner() then raise insufficient_privilege using message = 'Owner access required'; end if;
  return (with recent as materialized (
    select * from public.usage_events where day between today-29 and today
  ), quiz as (
    select browser_id,lesson_id,
      min(id) filter (where event in ('quiz_start','quiz_set_open')) as opened,
      max(id) filter (where event = 'quiz_answer') as answered,
      max(id) filter (where event = 'quiz_set_completed') as completed
    from recent where event in ('quiz_start','quiz_set_open','quiz_answer','quiz_set_completed')
    group by browser_id,lesson_id
  ) select jsonb_build_object(
    'daily',(select jsonb_agg(jsonb_build_object('day',today-i,'count',coalesce(d.count,0)) order by i desc)
      from generate_series(0,29) i left join (select day,count(*) from recent group by day) d on d.day = today-i),
    'lessons',coalesce((select jsonb_agg(to_jsonb(r) order by count desc,lesson_id) from (
      select lesson_id,count(*) from recent where event = 'lesson_open' group by lesson_id order by count(*) desc,lesson_id limit 20
    ) r),'[]'::jsonb),
    'breakdown',coalesce((select jsonb_agg(to_jsonb(r)) from (
      select event,tab,value,count(*) from recent group by event,tab,value
    ) r),'[]'::jsonb),
    'quiz',(select jsonb_build_object('opened',count(*) filter (where opened is not null),
      'answered',count(*) filter (where opened < answered),
      'completed',count(*) filter (where opened < answered and opened < completed and exists (
        select 1 from recent a where a.browser_id = q.browser_id and a.lesson_id = q.lesson_id
          and a.event = 'quiz_answer' and a.id > q.opened and a.id < q.completed))) from quiz q)
  ));
end $$;

create or replace function public.admin_raw_page(table_name text,page_offset integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare ordering text;
declare result jsonb;
begin
  if not public.is_admin_owner() then raise insufficient_privilege using message = 'Owner access required'; end if;
  if page_offset is null or page_offset < 0 then raise exception 'Invalid page offset' using errcode = '22023'; end if;
  ordering := case table_name
    when 'admin_history' then 'id desc'
    when 'usage_pings' then 'day desc, first_seen desc, browser_id desc'
    when 'lesson_votes' then 'updated_at desc, browser_id, lesson_id'
    when 'feedback_reports' then 'id desc'
    when 'usage_events' then 'day desc, id desc'
  end;
  if ordering is null then raise exception 'Table not available' using errcode = '22023'; end if;
  execute format('select coalesce(jsonb_agg(to_jsonb(r) order by %s),''[]''::jsonb)
    from (select * from public.%I order by %s limit 51 offset $1) r',ordering,table_name,ordering)
    into result using page_offset;
  return result;
end $$;

revoke all on function public.feedback_consume_quota(text,date,text,integer,integer),
  public.record_vote(text,text,smallint), public.submit_feedback(text,text,text,text,text), public.record_events(text,date,jsonb),
  public.admin_feedback_page(text,text,integer), public.admin_set_feedback_status(bigint,text),
  public.admin_feedback_summary(), public.admin_behavior_summary(), public.admin_raw_page(text,integer)
  from public, anon, authenticated, admin_reader;
grant execute on function public.record_vote(text,text,smallint), public.submit_feedback(text,text,text,text,text),
  public.record_events(text,date,jsonb) to anon;
grant execute on function public.admin_feedback_page(text,text,integer), public.admin_set_feedback_status(bigint,text),
  public.admin_feedback_summary(), public.admin_behavior_summary(), public.admin_raw_page(text,integer) to authenticated;

notify pgrst, 'reload schema';
commit;
