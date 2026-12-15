import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { createHash, randomUUID } from "node:crypto";
import { checkForUpdate, DELIVERY_TARGETS, DeliveryError } from "../src/index.mjs";

const query = { package: "fyraxconvert-desktop", platform: "windows", arch: "x64", version: "1.9.9" };
const id = randomUUID();
const release = {
  ...query, id, appKey: "fyraconvert", channel: "stable", version: "1.10.0", filename: "Setup.exe", size: 9,
  sha256: createHash("sha256").update("installer").digest("hex"),
  sha512: createHash("sha512").update("installer").digest("base64"),
  publishedAt: "2026-12-12T08:00:00.000Z", downloadUrl: `/api/v1/downloads/${id}`, notes: {zh:"新版本",en:"New version"},
};

test("anonymous desktop checks carry only the selected release track and installed version", async t => {
  const requests = [];
  const server = createServer((req, res) => {
    requests.push({ url: req.url, token: req.headers.authorization, cookie: req.headers.cookie });
    res.writeHead(200, {"Content-Type":"application/json"});
    res.end(JSON.stringify(requests.length === 1 ? {updateAvailable:true,release} : {updateAvailable:false}));
  }).listen(0,"127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const origin = `http://127.0.0.1:${server.address().port}`;
  const next = await checkForUpdate({ ...query, origin, token:"not-for-releases" });
  assert.deepEqual(next, {updateAvailable:true,release});
  assert.deepEqual(requests[0], {url:"/api/v1/updates/check?package=fyraxconvert-desktop&platform=windows&arch=x64&channel=stable&version=1.9.9",token:undefined,cookie:undefined});
  const none = await checkForUpdate({...query, origin, package:"fyraspan-desktop", channel:"beta"});
  assert.deepEqual(none, {updateAvailable:false});
  assert.match(requests[1].url, /package=fyraspan-desktop.*channel=beta/);
});

test("accept explicit release time offsets but reject timezone-less timestamps", async () => {
  const lookup = publishedAt => checkForUpdate({ ...query, origin:"https://releases.example",
    fetch:async()=>Response.json({updateAvailable:true,release:{...release,publishedAt}}) });
  const result = await lookup("2026-12-12T16:00:00.123456+08:00");
  assert.equal(Date.parse(result.release.publishedAt), Date.parse("2026-12-12T08:00:00.123Z"));
  await assert.rejects(lookup("2026-12-12T16:00:00"), /mismatched/);
});

test("reject invalid origins, mismatched builds and external download targets", async () => {
  const options = {...query, origin:"https://releases.example"};
  for (const origin of ["http://releases.example", "https://user@releases.example", "https://releases.example/?x=1"]) {
    await assert.rejects(checkForUpdate({...options,origin}), TypeError);
  }
  for (const override of [{arch:"arm64"},{appKey:"fyrax3d-convert"},{sha512:"bad"},{channel:"develop"},
    {version:"1.10.0-rc.2"},{filename:"../other.exe"},{downloadUrl:"//files.example/setup.exe"},{downloadUrl:`/api/v1/downloads/${randomUUID()}`}]) {
    await assert.rejects(checkForUpdate({...options,fetch:async()=>Response.json({updateAvailable:true,release:{...release,...override}})}), /mismatched/);
  }
  await assert.rejects(checkForUpdate({...options,fetch:async()=>new Response(null,{status:503})}), DeliveryError);
});

test("supports fyrax-android on android arm64 and universal tracks", async () => {
  assert.deepEqual(DELIVERY_TARGETS["fyrax-android"], { appKey: "fyrax", websiteId: "fyrax", licenseId: null });
  for (const arch of ["arm64", "universal"]) {
    const apkId = randomUUID();
    const apkRelease = {
      id: apkId,
      appKey: "fyrax",
      package: "fyrax-android",
      platform: "android",
      arch,
      channel: "stable",
      version: "0.1.0",
      filename: `FyraX-Mobile-0.1.0-android-${arch}.apk`,
      size: 12,
      sha256: createHash("sha256").update("apk-artifact").digest("hex"),
      sha512: createHash("sha512").update("apk-artifact").digest("base64"),
      notes: { zh: "安卓版本", en: "Android release" },
      publishedAt: "2026-12-15T01:00:00.000Z",
      downloadUrl: `/api/v1/downloads/${apkId}`,
    };
    const result = await checkForUpdate({
      origin: "https://fyrax.bimcc.com",
      package: "fyrax-android",
      platform: "android",
      arch,
      version: "0.0.1",
      fetch: async (url) => {
        assert.equal(
          url.href,
          `https://fyrax.bimcc.com/api/v1/updates/check?package=fyrax-android&platform=android&arch=${arch}&channel=stable&version=0.0.1`,
        );
        return Response.json({ updateAvailable: true, release: apkRelease });
      },
    });
    assert.deepEqual(result, { updateAvailable: true, release: apkRelease });
  }
});
