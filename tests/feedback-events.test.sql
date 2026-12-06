\set ON_ERROR_STOP on
\ir admin-query-v2.test.sql

alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;
\ir ../supabase/feedback-events.sql
\ir ../supabase/feedback-events.sql
\ir ../supabase/admin-query-v2.sql

set role anon;
do $$
declare
  browser constant text := repeat('a',32);
  today constant date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  batch constant jsonb := '[{"event":"lesson_open","lesson_id":"lesson-1"},{"event":"quiz_start","lesson_id":"lesson-1"},
    {"event":"quiz_answer","lesson_id":"lesson-1","value":0},{"event":"quiz_answer","lesson_id":"lesson-1"},
    {"event":"quiz_set_completed","lesson_id":"lesson-1"},{"event":"tab_open","tab":"quiz"},{"event":"search"}]';
  relation text;
begin
  foreach relation in array array['lesson_votes','feedback_reports','usage_events','feedback_daily_quota','vote_daily_activity'] loop
    if has_table_privilege(current_user,'public.' || relation,'SELECT,INSERT,UPDATE,DELETE')
      or has_table_privilege('authenticated','public.' || relation,'SELECT,INSERT,UPDATE,DELETE') then
      raise exception 'Direct access to %',relation;
    end if;
  end loop;
  if has_function_privilege(current_user,'public.admin_feedback_page(text,text,integer)','EXECUTE')
    or has_function_privilege(current_user,'public.admin_behavior_summary()','EXECUTE')
    or has_function_privilege(current_user,'public.feedback_consume_quota(text,date,text,integer,integer)','EXECUTE') then
    raise exception 'Anonymous privileged RPC access';
  end if;
  perform public.record_vote(browser,'lesson-1',1::smallint);
  perform public.record_vote(browser,'lesson-1',-1::smallint);
  perform public.record_vote(browser,'lesson-2',1::smallint);
  perform public.record_vote(browser,'lesson-2',0::smallint);
  for i in 5..80 loop
    perform public.record_vote(browser,'lesson-2',0::smallint);
  end loop;
  begin
    perform public.record_vote(browser,'lesson-2',1::smallint);
    raise exception 'Vote cap not enforced';
  exception when sqlstate 'PT429' then null;
  end;
  for i in 1..5 loop
    perform public.submit_feedback(browser,'lesson-1','accuracy','Test report','en');
  end loop;
  begin
    perform public.submit_feedback(browser,'lesson-1','accuracy','Over cap','en');
    raise exception 'Report cap not enforced';
  exception when sqlstate 'PT429' then null;
  end;
  begin
    perform public.submit_feedback(browser,'lesson-1','unknown',repeat('a',2001),'xx');
    raise exception 'Invalid report accepted';
  exception when invalid_parameter_value then null;
  end;
  perform public.record_events(browser,today,batch);
  for i in 1..15 loop
    perform public.record_events(repeat('b',32),today,(select jsonb_agg('{"event":"search"}'::jsonb) from generate_series(1,20)));
  end loop;
  begin
    perform public.record_events(repeat('b',32),today,batch);
    raise exception 'Event cap not enforced';
  exception when sqlstate 'PT429' then null;
  end;
  begin
    perform public.record_events(browser,today,(select jsonb_agg('{"event":"search"}'::jsonb) from generate_series(1,21)));
    raise exception 'Batch cap not enforced';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.record_events(browser,today,'[{"event":"search"},{"event":"chat_question","query":"forbidden"}]');
    raise exception 'Event content accepted';
  exception when invalid_parameter_value then null;
  end;
end $$;
reset role;

set role authenticated;
begin read only;
do $$
declare f jsonb; b jsonb; relation text;
begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
  begin
    perform public.admin_feedback_summary();
    raise exception 'Non-owner read accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.admin_set_feedback_status(1,'done');
    raise exception 'Non-owner update accepted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
  f := public.admin_feedback_summary();
  b := public.admin_behavior_summary();
  if f->'totals' <> '{"likes":0,"dislikes":1}'::jsonb or f#>>'{daily,29,likes}' <> '2'
    or b->'quiz' <> '{"opened":1,"answered":1,"completed":1}'::jsonb
    or b#>>'{daily,29,count}' <> '307' then
    raise exception 'Unexpected summaries % %',f,b;
  end if;
  if jsonb_array_length(public.admin_feedback_page('new','accuracy',1)) <> 4
    or public.admin_feedback_page('done',null,0) <> '[]'::jsonb then
    raise exception 'Unexpected report filters';
  end if;
  foreach relation in array array['lesson_votes','feedback_reports','usage_events'] loop
    if jsonb_array_length(public.admin_raw_page(relation,0)) = 0
      or jsonb_array_length(public.admin_query('select * from public.' || relation || ' limit 1')->'rows') <> 1 then
      raise exception 'Missing owner data for %',relation;
    end if;
  end loop;
  begin
    perform public.admin_query('select * from vote_daily_activity');
    raise exception 'Internal table readable';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;
do $$
begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
  perform public.admin_set_feedback_status(1,'read');
  perform public.admin_set_feedback_status(1,'done');
  if jsonb_array_length(public.admin_feedback_page('done',null,0)) <> 1 then
    raise exception 'Report status not saved';
  end if;
end $$;
reset role;
select 'Feedback, behavior, quotas, owner access, raw data and SQL passed' as result;
