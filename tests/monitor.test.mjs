import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {bundle, classify, dates, evidenceState, lessonFor, recentSloMisses, runStatus, sourceSnapshot, summary, update, windowDays} from "../monitor.mjs";

const empty = {days:{}};
const sample = (lesson,evidence) => ({lesson,evidence,workflows:{}});
const at = time => new Date(`2026-11-28T${time}:00+07:00`);
const day = "2026-11-28";

test("reads literal app bundle without evaluating it and verifies dated lesson", () => {
  const data = bundle('// heading\nwindow.D = {"rotation_state":{"last_updated":"2026-11-28","today_pillar_id":2},"briefings":[{"date":"2026-11-28","pillar_id":2}]};\n',"D");
  assert.equal(lessonFor(data,day).pillar_id,2);
  assert.equal(lessonFor(data,"2026-11-29"),null);
  assert.throws(() => bundle('window.D = load();',"D"));
});
test("evidence uses the target UTC snapshot date, which starts at 07:00 Vietnam", () => {
  const now = dates(at("06:55"));
  assert.equal(now.utc,"2026-11-27");
  const snapshot = {date:now.utc, items:[{}], sources:{pubmed:{status:"ok",records:2},clinicaltrials:{status:"ok",records:2},openfda:{status:"unavailable",records:0}}};
  assert.equal(evidenceState(snapshot,now.date),"stale");
  assert.equal(evidenceState({...snapshot,date:day},now.date),"partial");
  assert.equal(evidenceState({date:day},day),null);
});
test("late freshness cannot backfill a pass, and observed misses survive recovery", () => {
  const early = update(empty,sample("stale","stale"),at("07:29"));
  const late = update(early,sample("ok","stale"),at("07:30"));
  assert.equal(late.days[day].lesson.slo,"missing");
  const missed = update(late,sample("deploy_failed","stale"),at("10:00"));
  const recovered = update(missed,sample("ok","ok"),at("10:18"));
  assert.equal(recovered.days[day].evidence.slo,"missed");
  assert.equal(recovered.days[day].evidence.state,"ok");
  assert.equal(recovered.days[day].lesson.slo,"missed");
});
test("partial current evidence is on time, while unobserved dates remain missing", () => {
  const before = update(empty,sample("ok","stale"),at("07:25"));
  const after = update(before,sample("no_data","partial"),at("09:44"));
  assert.equal(after.days[day].lesson.slo,"met");
  assert.equal(after.days[day].evidence.slo,"met");
  assert.deepEqual(summary(after,"evidence",at("09:45")),{met:1,missed:0,missing:29,rate:1,meetsTarget:null});
  assert.equal(classify("stale","ok",true),"deploy_failed");
  assert.equal(classify(null,"ok",true),"no_data");
});
test("uses each Pages response timestamp, rather than completion of the collector batch", () => {
  const observedAt = {lesson:at("07:29"),evidence:at("09:59")};
  const result = update(empty,{...sample("ok","partial"),observedAt},at("10:01")).days[day];
  assert.equal(result.lesson.slo,"met");
  assert.equal(result.evidence.slo,"met");
  assert.equal(result.firstLiveObservedAt,observedAt.lesson.toISOString());
  assert.equal(result.checkedAt,observedAt.evidence.toISOString());
  const nextMidnight = new Date("2026-11-29T00:00:02+07:00");
  const split = update(empty,{...sample("ok","stale"),observedAt:{lesson:at("23:59"),evidence:nextMidnight}},nextMidnight);
  assert.equal(split.days[day].firstLiveObservedAt,at("23:59").toISOString());
  assert.equal(split.days["2026-11-29"].lesson,undefined);
  assert.equal(split.days["2026-11-29"].evidence.state,"stale");
});
test("the 95% target distinguishes one miss from two with full coverage", () => {
  const now = at("11:00");
  const days = Object.fromEntries(windowDays(now).map(date => [date,{lesson:{slo:"met"}}]));
  days[day].lesson.slo = "missed";
  assert.equal(summary({days},"lesson",now).meetsTarget,true);
  days["2026-11-27"].lesson.slo = "missed";
  assert.equal(summary({days},"lesson",now).meetsTarget,false);
});
test("alerts include only observed misses in today and yesterday's VN dates", () => {
  const history = {days:{
    "2026-11-26":{lesson:{slo:"missed"}},
    "2026-11-27":{lesson:{slo:"missed"},evidence:{slo:"missing"}},
    "2026-11-28":{lesson:{slo:"met"},evidence:{slo:"missed"}},
    "2026-11-29":{evidence:{slo:"missed"}}
  }};
  assert.deepEqual(recentSloMisses(history,at("00:01")),["2026-11-27:lesson","2026-11-28:evidence"]);
  assert.deepEqual(recentSloMisses({},at("00:01")),[]);
});
test("a rate-limited Actions read does not erase the last known run", () => {
  const prev = {days:{},workflows:{"pages.yml":{conclusion:"success"}}};
  const next = update(prev,{...sample("ok","ok"),workflows:{"pages.yml":null}},at("10:18"));
  assert.equal(next.workflows["pages.yml"].conclusion,"success");
});
test("new daily fields retain the first live observation and the latest available chart samples", () => {
  const quiz = {lessonId:"lesson-id",quizStored:2,quizValid:1};
  const data = {date:day,items:[{}],sources:{
    pubmed:{status:"ok",records:3,ignored:"not public history"},
    clinicaltrials:{status:"ok",records:4},openfda:{status:"unavailable",records:0}
  }};
  const sources = sourceSnapshot(data,day);
  assert.equal(sourceSnapshot(data,"2026-11-29"),null);
  assert.deepEqual(sources,{snapshotDate:day,sources:{
    pubmed:{status:"ok",records:3},clinicaltrials:{status:"ok",records:4},openfda:{status:"unavailable",records:0}
  }});
  const first = update(empty,{...sample("ok","partial"),quiz,sources},at("07:29"));
  const gap = update(first,sample("no_data","no_data"),at("09:00"));
  const next = update(gap,{...sample("ok","ok"),quiz:{...quiz,quizValid:2}},at("10:30"));
  assert.equal(next.days[day].firstLiveObservedAt,at("07:29").toISOString());
  assert.equal(next.days[day].quizValid,2);
  assert.equal(next.days[day].quizStored,2);
  assert.equal(next.days[day].lessonId,"lesson-id");
  assert.equal(next.days[day].snapshotDate,day);
  assert.deepEqual(next.days[day].sources,sources.sources);
});
test("workflow samples baseline without backfill, then deduplicate attempts and cache completion", async () => {
  const name = "pages.yml";
  const since = at("07:00").toISOString();
  const started = at("08:00").toISOString();
  const completed = at("08:15").toISOString();
  const updated = at("08:20").toISOString();
  const apiRun = {id:42,run_attempt:2,status:"completed",conclusion:"success",run_started_at:started,updated_at:updated};
  let calls = 0;
  const load = url => {
    calls++;
    if (url.includes("/attempts/2/jobs")) return {jobs:[{completed_at:completed},{completed_at:started}]};
    return {workflow_runs:[apiRun,{...apiRun,id:41,updated_at:at("06:00").toISOString()}]};
  };
  const initial = await runStatus(name,undefined,{},load);
  assert.equal(initial.latest.id,42);
  assert.deepEqual(initial.runs,[]);
  const first = update(empty,{...sample("ok","ok"),workflowRuns:{[name]:[]}},at("07:00"));
  assert.equal(first.workflowObservedSince[name],since);
  const sampled = await runStatus(name,since,{},load);
  assert.equal(sampled.runs[0].completedAt,completed);
  const record = {...sample("ok","ok"),workflowRuns:{[name]:sampled.runs}};
  const history = update(update(first,record,at("08:20")),record,at("09:00"));
  assert.deepEqual(Object.keys(history.workflowRuns[name]),["42:2"]);
  await runStatus(name,since,history.workflowRuns[name],load);
  assert.equal(calls,4);
  const gap = update(history,{...sample("ok","ok"),workflowRuns:{}},at("10:00"));
  assert.equal(gap.workflowRuns[name]["42:2"].completedAt,completed);
  assert.deepEqual(update(gap,{...sample("ok","ok"),workflowRuns:{}},new Date("2026-12-28T12:00:00+07:00")).workflowRuns[name],{});
});
test("cached durations do not consume the ten job requests per workflow sampling pass", async () => {
  const completedAt = at("08:15").toISOString();
  const apiRuns = Array.from({length:12},(_,i) => ({
    id:i+1,run_attempt:1,status:"completed",conclusion:"success",updated_at:completedAt
  }));
  let jobRequests = 0;
  const load = url => {
    if (!url.includes("/jobs")) return {workflow_runs:apiRuns};
    jobRequests++;
    return {jobs:[{completed_at:completedAt}]};
  };
  const since = at("07:00").toISOString();
  const first = await runStatus("pages.yml",since,{},load);
  assert.equal(jobRequests,10);
  assert.equal(first.runs[10].completedAt,null);
  const cached = Object.fromEntries(first.runs.map(run => [`${run.id}:1`,run]));
  const second = await runStatus("pages.yml",since,cached,load);
  assert.equal(jobRequests,12);
  assert.ok(second.runs.every(run => run.completedAt === completedAt));
});
test("the public page reads sampled workflow results and declares a favicon", () => {
  const dashboard = readFileSync(new URL("../dashboard.mjs",import.meta.url),"utf8");
  const page = readFileSync(new URL("../index.html",import.meta.url),"utf8");
  assert.match(dashboard,/history\.workflows/);
  assert.doesNotMatch(dashboard,/runStatus|api\.github\.com/);
  assert.match(page,/<link rel="icon"[^>]+href="data:image\/svg\+xml,/);
});
