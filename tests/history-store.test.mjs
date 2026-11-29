import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import test from "node:test";
import {historyStore, seedHistory} from "../history-store.mjs";

const url = "https://test.supabase.co";
const key = "sb_secret_test";

test("first import uses the last snapshot on the deployed branch before deletion", t => {
  const cwd = mkdtempSync(join(tmpdir(),"dlh-history-seed-"));
  t.after(() => rmSync(cwd,{recursive:true,force:true}));
  const git = (...args) => execFileSync("git",args,{cwd,stdio:"pipe",env:{
    ...process.env,GIT_AUTHOR_NAME:"Test",GIT_AUTHOR_EMAIL:"test@example.com",
    GIT_COMMITTER_NAME:"Test",GIT_COMMITTER_EMAIL:"test@example.com"
  }});
  const path = join(cwd,"history.json");
  git("init","-q","-b","main");
  writeFileSync(path,JSON.stringify({days:{"2026-11-29":{}}}));
  git("add","history.json");
  git("commit","-qm","Public snapshot at PR base");
  const cutover = {days:{"2026-11-29":{},"2026-11-30":{lesson:{slo:"missed"}}}};
  writeFileSync(path,JSON.stringify(cutover));
  git("commit","-qam","Monitor run after PR base");
  rmSync(path);
  git("commit","-qam","Private admin cutover");
  assert.deepEqual(seedHistory(cwd),cutover);
});

test("monitor requires a server key and reads and upserts the singleton snapshot", async () => {
  assert.throws(() => historyStore(url,""),/Missing GitHub Actions secret SUPABASE_SERVICE_ROLE_KEY/);
  assert.throws(() => historyStore(url,"sb_publishable_test"),/secret or service_role key/);
  const snapshot = {days:{},current:{archive:7}};
  const calls = [];
  const store = historyStore(url,key,async (path,options) => {
    calls.push({path,options});
    if (options.method === "POST") return new Response(null,{status:201});
    return Response.json(calls.length === 1 ? [] : [{snapshot}]);
  });
  assert.equal(await store.read(),null);
  await store.write(snapshot);
  assert.deepEqual(await store.read(),snapshot);
  assert.equal(calls[0].path,url+"/rest/v1/admin_history?id=eq.1&select=snapshot");
  assert.deepEqual(calls[0].options.headers,{apikey:key});
  assert.equal(calls[1].path,url+"/rest/v1/admin_history?on_conflict=id");
  assert.equal(calls[1].options.headers.Prefer,"resolution=merge-duplicates");
  assert.deepEqual(JSON.parse(calls[1].options.body),{id:1,snapshot});
});

test("monitor errors do not expose the service key or the response body", async () => {
  const store = historyStore(url,key,async () => new Response(key,{status:403}));
  await assert.rejects(store.read(),{message:"Supabase status storage returned HTTP 403"});
  const unreachable = historyStore(url,key,async () => { throw new Error(key); });
  await assert.rejects(unreachable.read(),{message:"Could not reach Supabase status storage"});
});

test("public workflow stages only the static shell and never posts SLO data to issues", () => {
  const workflow = readFileSync(new URL("../.github/workflows/publish.yml",import.meta.url),"utf8");
  const stage = workflow.split("- name: Stage static admin shell")[1].split("- uses:")[0];
  assert.doesNotMatch(stage,/history\.json|history-store\.mjs|collect\.mjs|SUPABASE_SERVICE_ROLE_KEY/);
  assert.doesNotMatch(workflow,/gh issue|issues: write/);
});
