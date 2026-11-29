import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {bundle, classify, dates, evidenceState, lessonFor, summary, update, windowDays} from "../monitor.mjs";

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
test("the 95% target distinguishes one miss from two with full coverage", () => {
  const now = at("11:00");
  const days = Object.fromEntries(windowDays(now).map(date => [date,{lesson:{slo:"met"}}]));
  days[day].lesson.slo = "missed";
  assert.equal(summary({days},"lesson",now).meetsTarget,true);
  days["2026-11-27"].lesson.slo = "missed";
  assert.equal(summary({days},"lesson",now).meetsTarget,false);
});
test("a rate-limited Actions read does not erase the last known run", () => {
  const prev = {days:{},workflows:{"pages.yml":{conclusion:"success"}}};
  const next = update(prev,{...sample("ok","ok"),workflows:{"pages.yml":null}},at("10:18"));
  assert.equal(next.workflows["pages.yml"].conclusion,"success");
});
test("the public page reads sampled workflow results and declares a favicon", () => {
  const dashboard = readFileSync(new URL("../dashboard.mjs",import.meta.url),"utf8");
  const page = readFileSync(new URL("../index.html",import.meta.url),"utf8");
  assert.match(dashboard,/history\.workflows/);
  assert.doesNotMatch(dashboard,/runStatus|api\.github\.com/);
  assert.match(page,/<link rel="icon"[^>]+href="data:image\/svg\+xml,/);
});
