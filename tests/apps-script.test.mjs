import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {createHmac} from "node:crypto";

const script = project => readFileSync(new URL(`../apps_script/${project}/Code.gs`,import.meta.url),"utf8");
test("owner stats deduplicate devices within windows and separate new from returning", () => {
  const ctx = {};
  runInNewContext(script("stats"),ctx);
  const rows = [["a",100,100,"[100]"],["b",81,100,"[81,97,100]"],["c",94,94,"[94]"],["d",71,71,"[71]"],["e",70,70,"[70]"]];
  assert.equal(JSON.stringify(ctx.countUsage_(rows,100)),JSON.stringify({dau:2,wau:3,mau:4,fresh:1,returning:1}));
  const history = {days:{"2026-11-29":{lesson:{slo:"missed"},evidence:{slo:"missing"}}}};
  const keys = ctx.pendingAlerts_(history,"2026-11-29","2026-11-28",{}).map(row => row.key);
  assert.equal(keys.join(),"2026-11-29:lesson");
  assert.equal(ctx.pendingAlerts_(history,"2026-11-29","2026-11-28",{"2026-11-29:lesson":true}).length,0);
});
test("collector validates input, hashes IDs and writes once per date", () => {
  let date = "2026-11-28";
  let writes = 0;
  const rows = [["usage_key","first_day","last_day","active_days"]];
  const sheet = {
    getLastRow:() => rows.length, getMaxRows:() => 100,
    getRange:row => ({
      createTextFinder:key => ({matchEntireCell:() => ({findNext:() => {
        const index = rows.findIndex(r => r[0]===key);
        return index >= 0 ? {getRow:() => index+1} : null;
      }})}),
      setValues:([value]) => { writes++; rows[row-1]=value; },
      getValues:() => [rows[row-1]]
    })
  };
  const ctx = {
    Utilities:{formatDate:() => date, Charset:{UTF_8:"utf8"},
      computeHmacSha256Signature:(message,key) => Array.from(createHmac("sha256",key).update(message).digest())},
    SpreadsheetApp:{openById:() => ({getSheetByName:() => sheet}), flush:() => {}},
    PropertiesService:{getScriptProperties:() => ({getProperty:() => "a".repeat(32)})},
    CacheService:{getScriptCache:() => ({get:() => "0",put:() => {}})},
    LockService:{getScriptLock:() => ({tryLock:() => true,hasLock:() => true,releaseLock:() => {}})},
    ContentService:{MimeType:{JSON:"json"},createTextOutput:json => ({setMimeType:() => JSON.parse(json)})}
  };
  runInNewContext(script("collector"),ctx);
  const id = "ef".repeat(16);
  const ping = payload => ctx.doPost({postData:{contents:JSON.stringify(payload)}}).ok;
  assert.equal(ping({id,date,email:"ignored"}),false);
  assert.equal(ping({id,date:"2026-11-27"}),false);
  assert.equal(ping({id,date}),true);
  assert.equal(ping({id,date}),true);
  assert.equal(writes,1);
  assert.match(rows[1][0],/^u:[a-f0-9]{64}$/);
  assert.notEqual(rows[1][0],"u:"+id);
  date = "2026-11-29";
  assert.equal(ping({id,date}),true);
  assert.equal(rows[1][2],rows[1][1]+1);
});
