import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createPkce, readCallback, readEmailCode, readEmailCodeDigit, resultCsv, usageClient} from "../usage-client.mjs";

const url = "https://example.supabase.co/";
const key = "sb_publishable_test";
const jwtWithRole = role => ["stub",Buffer.from(JSON.stringify({role})).toString("base64url"),"stub"].join(".");

test("raw data RPC paginates, SQL preserves server column order, and errors expose only a code", async () => {
  const calls = [];
  const rows = Array.from({length:51},(_,id) => ({id}));
  const replies = [Response.json(rows),Response.json({columns:["day","browser_id"],rows:[]}),
    Response.json({code:"22023",message:"private details"},{status:400})];
  const client = usageClient(url,key,async (path,request) => {
    calls.push([new URL(path).pathname,JSON.parse(request.body),request.headers.Authorization,request.cache]);
    return replies.shift();
  });
  await assert.rejects(client.rawPage("","admin_history",0),/Login required/);
  await assert.rejects(client.query("","select * from admin_history"),/Login required/);
  assert.deepEqual(await client.rawPage("token","usage_pings",50),{rows:rows.slice(0,50),more:true});
  assert.deepEqual(await client.query("token","select day,browser_id from usage_pings"),{columns:["day","browser_id"],rows:[]});
  await assert.rejects(client.query("token","bad query"),{message:"Supabase HTTP 400",code:"22023"});
  assert.deepEqual(calls,[
    ["/rest/v1/rpc/admin_raw_page",{table_name:"usage_pings",page_offset:50},"Bearer token","no-store"],
    ["/rest/v1/rpc/admin_query",{sql:"select day,browser_id from usage_pings"},"Bearer token","no-store"],
    ["/rest/v1/rpc/admin_query",{sql:"bad query"},"Bearer token","no-store"]
  ]);
});

test("raw CSV retains field order and escapes JSON, delimiters and spreadsheet formulas", () => {
  assert.equal(resultCsv(["snapshot","id"],[{id:1,snapshot:{value:"a,b"}},{id:"  =1+1",snapshot:null}]),
    "\"snapshot\",\"id\"\r\n\"{\"\"value\"\":\"\"a,b\"\"}\",\"1\"\r\n\"\",\"'  =1+1\"\r\n");
});

test("advanced SQL retains computed column labels and the truncation flag", async () => {
  const result = {columns:["?column?","day_1"],rows:[{"?column?":1,day_1:"2026-11-30"}],truncated:true};
  const client = usageClient(url,key,async () => Response.json(result));
  assert.deepEqual(await client.query("token","select 1, day as day_1 from usage_pings"),result);
  result.truncated = "true";
  await assert.rejects(client.query("token","select 1"),/Invalid SQL result/);
});

test("usage configuration rejects empty, off-domain, and secret keys", () => {
  assert.equal(usageClient("",""),null);
  assert.equal(usageClient("https://example.supabase.co.evil.example",key),null);
  assert.equal(usageClient(url,"sb_secret_test"),null);
  assert.equal(usageClient(url,jwtWithRole("service_role")),null);
  assert.ok(usageClient(url,jwtWithRole("anon")));
});

test("PKCE generates a SHA-256 challenge and removes callback credentials from the URL", async () => {
  const {verifier,challenge} = await createPkce();
  assert.match(verifier,/^[A-Za-z0-9_-]{43}$/);
  assert.equal(challenge,createHash("sha256").update(verifier).digest("base64url"));
  assert.deepEqual(readCallback("https://admin.example/usage.html?lang=en&code=once"),{
    code:"once",error:false,url:"https://admin.example/usage.html?lang=en"
  });
  assert.deepEqual(readCallback("https://admin.example/usage.html#error_code=otp_expired&error_description=Expired"),{
    code:null,error:true,url:"https://admin.example/usage.html"
  });
  assert.equal(readCallback("https://admin.example/usage.html#access_token=ignored&refresh_token=ignored").url,
    "https://admin.example/usage.html");
});

test("magic-link login uses the allowlisted redirect, exchanges PKCE, and refreshes the owner session", async () => {
  const requests = [];
  const rows = [{date:"2026-11-28",dau:0,wau:2,mau:4,fresh:0,returning:0}];
  const email = "owner@example.com";
  const ok = (body,status = 200) => ({ok:true,status,json:async () => body});
  const client = usageClient(url,key,async (url,request) => {
    requests.push({path:new URL(url).pathname,query:new URL(url).search,...request,body:JSON.parse(request.body)});
    if (url.endsWith("grant_type=pkce")) return ok({access_token:"test-access",refresh_token:"test-refresh",expires_in:3600});
    if (url.endsWith("grant_type=refresh_token")) return ok({access_token:"new-access",refresh_token:"new-refresh",expires_in:3600});
    if (url.endsWith("/usage_daily")) return ok(rows);
    if (url.includes("/logout")) return ok(null,204);
    return ok({});
  });
  await assert.rejects(client.daily(""),/Login required/);
  assert.equal(requests.length,0);
  const redirect = "https://admin.example/usage.html";
  await client.sendLink(email,redirect,"challenge");
  const session = await client.exchange("once","verifier");
  assert.equal(session.accessToken,"test-access");
  assert.equal(session.refreshToken,"test-refresh");
  assert.ok(session.expiresAt > Date.now());
  assert.deepEqual(await client.daily(session.accessToken),rows);
  const refreshed = await client.refresh(session.refreshToken);
  assert.equal(refreshed.refreshToken,"new-refresh");
  await client.signOut(refreshed.accessToken);
  assert.deepEqual(requests.map(({path,query,body}) => [path+query,body]),[
    ["/auth/v1/otp?redirect_to=https%3A%2F%2Fadmin.example%2Fusage.html",{email,create_user:false,code_challenge:"challenge",code_challenge_method:"s256"}],
    ["/auth/v1/token?grant_type=pkce",{auth_code:"once",code_verifier:"verifier"}],
    ["/rest/v1/rpc/usage_daily",{}],["/auth/v1/token?grant_type=refresh_token",{refresh_token:"test-refresh"}],
    ["/auth/v1/logout?scope=local",{}]
  ]);
  assert.deepEqual(requests.map(x => x.headers.Authorization),[undefined,undefined,"Bearer test-access",undefined,"Bearer new-access"]);
  assert.ok(requests.every(x => x.headers.apikey === key && x.cache === "no-store"));
});

test("email code accepts only six digits, including leading zeros and paste separators", () => {
  assert.equal(readEmailCode("012345"),"012345");
  assert.equal(readEmailCode(" 012-345\n"),"012345");
  for (const invalid of ["1234","0123456","012x345","１２３４５６"]) {
    assert.equal(readEmailCode(invalid),null);
  }
});

test("typing in a filled email code box replaces the digit at either caret position", () => {
  assert.equal(readEmailCodeDigit("08","8"),"8");
  assert.equal(readEmailCodeDigit("80","8"),"8");
  assert.equal(readEmailCodeDigit("",null),"");
});

test("email OTP verifies a six-character string and returns the same session shape as PKCE", async () => {
  const requests = [];
  const replies = [
    Response.json({access_token:"otp-access",refresh_token:"otp-refresh",expires_in:3600}),
    Response.json({error_code:"otp_expired"},{status:403}),
    Response.json({}),
    Response.json({error_code:"over_email_send_rate_limit"},{status:429})
  ];
  const client = usageClient(url,key,async (path,request) => {
    requests.push([path,request.method,request.headers,JSON.parse(request.body)]);
    return replies.shift();
  });
  const email = "owner@example.com";
  const session = await client.verifyOtp(email,"012345");
  assert.deepEqual([session.accessToken,session.refreshToken],["otp-access","otp-refresh"]);
  assert.ok(session.expiresAt > Date.now());
  await assert.rejects(client.verifyOtp(email,"111111"),{status:403});
  await assert.rejects(client.verifyOtp(email,"222222"),/valid session/);
  await assert.rejects(client.sendLink(email,"https://admin.example/usage.html","challenge"),{status:429});
  assert.deepEqual(requests[0],[
    new URL("/auth/v1/verify",url).href,"POST",{apikey:key,"Content-Type":"application/json"},
    {email,token:"012345",type:"email"}
  ]);
});

test("non-owner access, malformed sessions and malformed totals are rejected", async () => {
  const denied = usageClient(url,key,async () => ({ok:false,status:403}));
  await assert.rejects(denied.daily("test"),/403/);
  const malformed = usageClient(url,key,async () => ({ok:true,status:200,json:async () => ({})}));
  await assert.rejects(malformed.exchange("once","verifier"),/valid session/);
  await assert.rejects(malformed.refresh("test"),/valid session/);
  await assert.rejects(malformed.daily("test"),/Invalid usage data/);
});

test("private status RPC requires a bearer token and distinguishes denial from an empty snapshot", async () => {
  const snapshot = {days:{},current:{archive:7}};
  const replies = [Response.json(null),Response.json(snapshot),new Response(null,{status:403}),Response.json([])];
  const client = usageClient(url,key,async (path,options) => {
    assert.equal(path,"https://example.supabase.co/rest/v1/rpc/admin_snapshot");
    assert.equal(options.headers.Authorization,"Bearer owner-token");
    assert.equal(options.cache,"no-store");
    return replies.shift();
  });
  await assert.rejects(client.snapshot(""),/Login required/);
  assert.equal(await client.snapshot("owner-token"),null);
  assert.deepEqual(await client.snapshot("owner-token"),snapshot);
  await assert.rejects(client.snapshot("owner-token"),/403/);
  await assert.rejects(client.snapshot("owner-token"),/Invalid status snapshot/);
});

test("engagement RPCs authenticate, filter inbox and bound pages", async () => {
  const calls = [], feedback = {totals:{likes:1,dislikes:0},daily:[],lessons:[]};
  const behavior = {quiz:{},daily:[],lessons:[],breakdown:[]};
  const replies = [feedback,behavior,Array.from({length:51},(_,id) => ({id})),{ok:true}];
  const client = usageClient(url,key,async (path,options) => {
    assert.equal(options.headers.Authorization,"Bearer owner");
    calls.push([path.split("/").at(-1),JSON.parse(options.body)]);
    return Response.json(replies.shift());
  });
  await assert.rejects(client.feedbackSummary(""),/Login required/);
  assert.deepEqual(await client.feedbackSummary("owner"),feedback);
  assert.deepEqual(await client.behaviorSummary("owner"),behavior);
  const page = await client.feedbackPage("owner","new","",50);
  assert.equal(page.rows.length,50);
  assert.equal(page.more,true);
  await client.setFeedbackStatus("owner",7,"done");
  assert.deepEqual(calls,[["admin_feedback_summary",{}],["admin_behavior_summary",{}],
    ["admin_feedback_page",{p_status:"new",p_reason:null,p_offset:50}],
    ["admin_set_feedback_status",{p_id:7,p_status:"done"}]]);
});
