import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {readFileSync} from "node:fs";
import test from "node:test";

test("SLO issue deduplication recognizes both GitHub Actions bot logins", t => {
  const workflow = readFileSync(new URL("../.github/workflows/publish.yml",import.meta.url),"utf8");
  const filter = workflow.match(/gh issue list .*--jq '([^']+)'/)?.[1];
  assert.ok(filter);

  const issues = [
    {author:{id:"BOT",is_bot:true,login:"app/github-actions",name:"github-actions"},title:"SLO miss: lesson (2026-11-29 VN)"},
    {author:{id:"BOT",is_bot:true,login:"github-actions[bot]",name:"github-actions"},title:"SLO miss: evidence (2026-11-29 VN)"},
    {author:{id:"USER",is_bot:false,login:"public-user",name:"Public User"},title:"SLO miss: lesson (2026-11-28 VN)"},
    {author:{id:"OTHER",is_bot:true,login:"app/other-bot",name:"Other Bot"},title:"SLO miss: evidence (2026-11-28 VN)"}
  ];
  const result = spawnSync("jq",["-r",filter],{input:JSON.stringify(issues),encoding:"utf8"});
  if (result.error?.code === "ENOENT") return t.skip("jq is required to run the workflow issue filter");
  assert.ifError(result.error);
  assert.equal(result.status,0,result.stderr);
  assert.deepEqual(result.stdout.trim().split("\n"),issues.slice(0,2).map(issue => issue.title));
});
