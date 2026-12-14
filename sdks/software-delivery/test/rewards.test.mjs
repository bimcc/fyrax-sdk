import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createModuleRewardsClient } from "../src/index.mjs";

const subject = {tenantId:randomUUID(), userId:"42"};
const target = {appKey:"fyraconvert",moduleKey:"pack:bim-rvt"};
const active = {
  ...subject,...target,source:"points",allowed:true,onlineOnly:true,balance:0,dailyPoints:1,referralPoints:2,
  inviteCode:randomUUID(),pointsCost:3,durationSeconds:120,validUntil:new Date(Date.now()+120000).toISOString(),
};
function client(fetch) {
  return createModuleRewardsClient({...subject, origin:"https://base.example",getAccessToken:()=>"demo",fetch});
}

test("login-free and points decisions are identity-bound and online-only", async () => {
  const r = client(async (url, options) => {
    assert.equal(url.pathname,"/api/v1/me/module-rewards");
    assert.equal(options.headers.get("Authorization"),"Bearer demo");
    assert.equal(options.cache,"no-store");
    assert.equal(options.redirect,"error");
    const module = Object.fromEntries(url.searchParams);
    return Response.json(module.appKey === "fyraspan" ? {...active,...module,source:"login_free",pointsCost:0,durationSeconds:0,validUntil:undefined} : active);
  });
  assert.equal((await r.get(target)).source,"points");
  assert.equal((await r.get({appKey:"fyraspan",moduleKey:"viewer-lite"})).source,"login_free");
  const offer = {...active,source:"none",allowed:false,validUntil:undefined};
  assert.equal((await client(async()=>Response.json(offer)).get(target)).allowed,false);
  for (const changes of [{tenantId:randomUUID()},{userId:"99"},{moduleKey:"different"},{appKey:"fyraspan"},
    {source:"login_free",validUntil:undefined},{pointsCost:0},{inviteCode:"no-code"},
    {validUntil:"2020-01-01T00:00:00Z"},{onlineOnly:false},{source:"unknown"},{source:"none",allowed:true}]) {
    await assert.rejects(client(async()=>Response.json({...active,...changes})).get(target),/Invalid or expired/);
  }
});

test("only caller actions are exposed; retries send the original receipt key and no price or user overrides", async () => {
  const seen = [];
  const r = client(async (url, options) => {
    assert.equal(options.method,"POST");
    const body = JSON.parse(options.body);
    seen.push(body);
    if (url.pathname.endsWith("/check-in")) return Response.json({credited:1,balance:3});
    if (url.pathname.endsWith("/referrals")) return Response.json({bound:true});
    assert.equal(url.pathname,"/api/v1/me/module-rewards/redeem");
    return Response.json({...body,balance:0,spent:3,validUntil:active.validUntil});
  });
  await r.checkIn();
  const inviteCode = randomUUID();
  await r.bindReferral(inviteCode);
  const action = {...target,requestId:randomUUID()};
  const original = await r.redeem({...action,pointsCost:0,userId:"999"});
  assert.deepEqual(await r.redeem(action), original);
  assert.deepEqual(seen, [{},{inviteCode},action,action]);
  assert.equal("reportUsage" in r,false);
});
