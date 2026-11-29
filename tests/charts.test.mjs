import {test} from "node:test";
import assert from "node:assert/strict";
import {chartRows, publicSeries, usageSeries} from "../charts.mjs";

const now = new Date("2026-11-28T12:00:00+07:00");
test("chart tables include missing data, zeros, and multiple values on the same date", () => {
  const days = ["2026-11-27","2026-11-28"];
  const number = value => value.toFixed(1);
  assert.deepEqual(chartRows(days,[[null,0],[[],[3.5,5]]],number,"Missing"),
    [["2026-11-27","Missing","Missing"],["2026-11-28","0.0","3.5, 5.0"]]);
  assert.deepEqual(chartRows(days,[["stale","ok"]],value => ({stale:"Stale",ok:"Current"})[value],"Missing"),
    [["2026-11-27","Stale"],["2026-11-28","Current"]]);
});
test("public chart data distinguishes zero from missing and converts VN timestamps", () => {
  const history = {
    days:{"2026-11-28":{
      lesson:{state:"ok",slo:"met"},evidence:{state:"partial",slo:"missed"},
      quizStored:2,quizValid:0,sources:{openfda:{status:"unavailable",records:0}},
      firstLiveObservedAt:"2026-11-28T00:29:30Z"
    }},
    workflowRuns:{"daily_refresh.yml":{
      "11:1":{conclusion:"failure",startedAt:"2026-11-27T17:01:00Z",completedAt:"2026-11-27T17:03:30Z",updated:"2026-11-27T17:03:35Z"},
      "12:1":{conclusion:"success",updated:"2026-11-28T00:10:00Z"}
    }}
  };
  const chart = publicSeries(history,now);
  assert.deepEqual([chart.days[0],chart.days.at(-1)],["2026-10-30","2026-11-28"]);
  assert.deepEqual(chart.quizzes.map(series => series.slice(-2)),[[null,2],[null,0]]);
  assert.deepEqual(chart.sourceCounts[2].slice(-2),[null,0]);
  assert.deepEqual(chart.sourceStates[2].slice(-2),["no_data","unavailable"]);
  assert.deepEqual(chart.lessonState.slice(-2),["no_data","ok"]);
  assert.deepEqual(chart.evidenceState.slice(-2),["no_data","partial"]);
  assert.deepEqual(chart.lessonSlo.slice(-2),["missing","met"]);
  assert.deepEqual(chart.evidenceSlo.slice(-2),["missing","missed"]);
  assert.deepEqual(chart.firstLive.slice(-2),[null,449.5]);
  assert.deepEqual(chart.runs[0].outcomes.slice(-2),[null,{success:1,failure:1,other:0}]);
  assert.deepEqual(chart.runs[0].durations.slice(-2),[[],[2.5]]);
});

test("private totals chart model accepts daily aggregates and does not backfill gaps", () => {
  const chart = usageSeries([{date:"2026-11-28",dau:0,wau:4,mau:9,fresh:0,returning:0}],now);
  assert.deepEqual(chart.dau.slice(-2),[null,0]);
  assert.deepEqual(chart.wau.slice(-2),[null,4]);
  assert.deepEqual(chart.mau.slice(-2),[null,9]);
  assert.deepEqual(chart.fresh.slice(-2),[null,0]);
  assert.deepEqual(chart.returning.slice(-2),[null,0]);
});
