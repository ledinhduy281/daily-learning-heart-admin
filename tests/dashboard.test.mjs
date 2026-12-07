import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createContext, runInContext} from "node:vm";

const source = readFileSync(new URL("../dashboard.mjs",import.meta.url),"utf8");
const fn = name => source.match(new RegExp(`^(?:async )?function ${name}\\([\\s\\S]*?^}`,"m"))[0];

test("routing shows the matching section and selects its template tab", () => {
  const sections = {feedback:{},behavior:{}};
  const tabLinks = Object.keys(sections).map(id => ({
    hash:`#${id}`,
    attrs:{},
    classList:{toggle(name, value) { assert.equal(name,"active"); this.active = value; }},
    setAttribute(key,value) { this.attrs[key] = value; },
    removeAttribute(key) { delete this.attrs[key]; }
  }));
  const context = createContext({tabLinks,$:id => sections[id]});
  runInContext(`
    let activeTab = "feedback";
    const selectedTab = () => activeTab, session = null;
    ${fn("route")}
    route();
  `,context);
  assert.equal(tabLinks[0].attrs["aria-current"],"page");
  assert.equal(tabLinks[0].classList.active,true);
  assert.equal(sections.feedback.hidden,false);
  runInContext('activeTab = "behavior"; route()',context);
  assert.equal(tabLinks[0].attrs["aria-current"],undefined);
  assert.equal(tabLinks[0].classList.active,false);
  assert.equal(sections.feedback.hidden,true);
  assert.equal(tabLinks[1].attrs["aria-current"],"page");
  assert.equal(tabLinks[1].classList.active,true);
  assert.equal(sections.behavior.hidden,false);
});

test("changing a report's status refreshes its cached raw row when returning to Raw data", async () => {
  let databaseStatus = "new", fetched = 0;
  const context = createContext({
    renderRaw() {}, renderEngagement() {}, async loadEngagement() {},
    client:{
      async setFeedbackStatus(_token,_id,status) { databaseStatus = status; },
      async rawPage(_token,table,offset) {
        assert.equal(table,"feedback_reports");
        assert.equal(offset,50);
        fetched++;
        return {rows:[{id:51,status:databaseStatus}]};
      }
    }
  });
  runInContext(`
    const session = {accessToken:"fixture"}, rawTables = {value:"feedback_reports"}, tabLinks = [];
    let activeTab = "raw", rawOffset = 50, pageVersion = 0, rawPending = false, rawPage, rawError;
    const selectedTab = () => activeTab;
    const engagement = {feedback:{data:{}},reports:{data:{}}};
    let statusPending = false, reportsOffset = 0;
    ${["loadRaw","route","updateReport"].map(fn).join("\n")}
  `,context);
  await runInContext("loadRaw(rawOffset)",context);
  assert.equal(runInContext("rawPage.rows[0].status",context),"new");
  await runInContext('activeTab = "feedback"; updateReport(51,"read")',context);
  assert.equal(runInContext("rawPage",context),null,"stale exports must be unavailable");
  runInContext('activeTab = "raw"; route()',context);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(fetched,2);
  assert.equal(runInContext("rawPage.rows[0].status",context),"read");
});
