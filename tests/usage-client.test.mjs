import {test} from "node:test";
import assert from "node:assert/strict";
import {usageClient} from "../usage-client.mjs";

const url = "https://example.supabase.co/";
const key = "sb_publishable_test";
const jwtWithRole = role => ["stub",Buffer.from(JSON.stringify({role})).toString("base64url"),"stub"].join(".");

test("usage configuration rejects empty, off-domain, and secret keys", () => {
  assert.equal(usageClient("",""),null);
  assert.equal(usageClient("https://example.supabase.co.evil.example",key),null);
  assert.equal(usageClient(url,"sb_secret_test"),null);
  assert.equal(usageClient(url,jwtWithRole("service_role")),null);
  assert.ok(usageClient(url,jwtWithRole("anon")));
});

test("OTP does not create users and only an owner session goes to the stats RPC", async () => {
  const requests = [];
  const rows = [{date:"2026-11-28",dau:0,wau:2,mau:4,fresh:0,returning:0}];
  const email = "owner@example.com";
  const ok = (body,status = 200) => ({ok:true,status,json:async () => body});
  const client = usageClient(url,key,async (url,request) => {
    requests.push({path:new URL(url).pathname,query:new URL(url).search,...request,body:JSON.parse(request.body)});
    if (url.endsWith("/verify")) return ok({access_token:"test-access",refresh_token:"not-used"});
    if (url.endsWith("/usage_daily")) return ok(rows);
    if (url.includes("/logout")) return ok(null,204);
    return ok({});
  });
  await assert.rejects(client.daily(""),/Login required/);
  assert.equal(requests.length,0);
  await client.sendCode(email);
  const token = await client.verifyCode(email,"123456");
  assert.equal(token,"test-access");
  assert.deepEqual(await client.daily(token),rows);
  await client.signOut(token);
  assert.deepEqual(requests.map(({path,query,body}) => [path+query,body]),[
    ["/auth/v1/otp",{email,create_user:false}],["/auth/v1/verify",{email,token:"123456",type:"email"}],
    ["/rest/v1/rpc/usage_daily",{}],["/auth/v1/logout?scope=local",{}]
  ]);
  assert.deepEqual(requests.map(x => x.headers.Authorization),[undefined,undefined,"Bearer test-access","Bearer test-access"]);
  assert.ok(requests.every(x => x.headers.apikey === key && x.cache === "no-store"));
});

test("non-owner access, verify errors and malformed totals are rejected", async () => {
  const denied = usageClient(url,key,async () => ({ok:false,status:403}));
  await assert.rejects(denied.daily("test"),/403/);
  const malformed = usageClient(url,key,async () => ({ok:true,status:200,json:async () => ({})}));
  await assert.rejects(malformed.verifyCode("owner@example.com","123456"),/access token/);
  await assert.rejects(malformed.daily("test"),/Invalid usage data/);
});
