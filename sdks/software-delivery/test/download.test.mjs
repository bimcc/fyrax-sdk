import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { downloadUpdate } from "@fyraopen/software-delivery/node";

const file = Buffer.alloc(180_000, 65);
const id = randomUUID();
const track = { package: "fyraxconvert-desktop", platform: "windows", arch: "x64", channel: "stable" };
const release = {
  ...track, id, appKey: "fyraconvert", version: "1.2.0", filename: "Setup.exe", size: file.length,
  sha256: createHash("sha256").update(file).digest("hex"), sha512: createHash("sha512").update(file).digest("base64"),
  publishedAt: "2026-12-12T08:00:00.000Z", notes: { zh: "", en: "Update" }, downloadUrl: `/api/v1/downloads/${id}`,
};

async function serve(t, handler) {
  const server = createServer(handler).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.close(); server.closeAllConnections(); });
  return `http://127.0.0.1:${server.address().port}`;
}

async function fixture(t, sendFile) {
  const directory = await mkdtemp(join(tmpdir(), "fyra-update-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const requests = [];
  const manifest = { ...release };
  const origin = await serve(t, (req, res) => {
    requests.push({ url: req.url, cookie: req.headers.cookie, authorization: req.headers.authorization });
    if (req.url.startsWith("/api/v1/updates/check?")) {
      const current = new URL(req.url, origin).searchParams.get("version");
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(current === manifest.version ? { updateAvailable: false } : { updateAvailable: true, release: manifest }));
    } else sendFile(res);
  });
  return { options: { ...track, origin, directory, version: "1.1.0" }, requests, manifest };
}

test("direct updates stream to a verified file; current builds never request a download", async t => {
  const { options, requests } = await fixture(t, res => { res.write(file.subarray(0, 1200)); res.end(file.subarray(1200)); });
  assert.deepEqual(await downloadUpdate({ ...options, version: release.version }), { updateAvailable: false });
  assert.equal(requests.length, 1);
  const result = await downloadUpdate({ ...options, token: "unused" });
  const path = join(options.directory, release.filename);
  assert.deepEqual(result, { updateAvailable: true, release, path });
  assert.deepEqual(await readFile(path), file);
  assert.deepEqual(requests[2], { url: release.downloadUrl + "?source=client", authorization: undefined, cookie: undefined });
  await assert.rejects(downloadUpdate(options), /already exists/);
  assert.equal(requests.length, 4);
  assert.deepEqual(await readdir(options.directory), [release.filename]);
});

test("follow only one explicitly approved signed redirect and keep private fields out of results", async t => {
  const observed = [];
  const storage = await serve(t, (req, res) => {
    observed.push([req.url, req.headers.authorization, req.headers.cookie, req.headers.referer]);
    res.end(file);
  });
  const signed = "/bucket/installer?X-Amz-Signature=private-example&part=a%2Fb";
  const { options, manifest } = await fixture(t, res => res.writeHead(302, { Location: storage + signed }).end());
  manifest.internalObject = signed;
  manifest.notes = { ...release.notes, internal: signed };
  await assert.rejects(downloadUpdate(options), /Unapproved/);
  await assert.rejects(downloadUpdate({ ...options, allowedDownloadOrigins: [storage + signed] }), /Expected an HTTPS origin/);
  assert.deepEqual(observed, []);
  const result = await downloadUpdate({ ...options, allowedDownloadOrigins: [storage] });
  assert.deepEqual(observed, [[signed, undefined, undefined, undefined]]);
  assert.deepEqual(result.release, release);
  assert.deepEqual(await readdir(options.directory), [release.filename]);
});

test("reject corrupt digests, wrong lengths and partial responses without leaving files", async t => {
  let send;
  const { options, manifest } = await fixture(t, res => send(res));
  for (const [changes, respond, reason] of [
    [{ sha256: "0".repeat(64) }, res => res.end(file), /checksum/],
    [{ sha512: Buffer.alloc(64).toString("base64") }, res => res.end(file), /checksum/],
    [{ size: 1 }, res => res.end(file), /size/],
    [{ size: 1 }, res => { res.write(file); res.end(); }, /size/],
    [{}, res => { res.write("short"); res.end(); }, /size/],
    [{}, res => res.writeHead(206).end("partial"), /206/],
    [{ filename: "COM1.exe" }, res => res.end(file), /filename/],
  ]) {
    Object.assign(manifest, release, changes);
    send = respond;
    await assert.rejects(downloadUpdate(options), reason);
    assert.deepEqual(await readdir(options.directory), []);
  }
});

test("cancel a live transfer, discard the partial file and sanitize the abort reason", async t => {
  const controller = new AbortController();
  const { options } = await fixture(t, res => {
    res.write(file.subarray(0, 2048));
    setImmediate(() => controller.abort(new Error("private-example")));
  });
  await assert.rejects(downloadUpdate({ ...options, signal: controller.signal }), error =>
    error.name === "AbortError" && !String(error).includes("private-example"));
  assert.deepEqual(await readdir(options.directory), []);
});

test("refuse credential-bearing locations, redirect chains, and private error bodies", async t => {
  const visits = [];
  const storage = await serve(t, (req, res) => {
    visits.push(req.url);
    if (req.url === "/chain") res.writeHead(307, { Location: "/extra" }).end();
    else res.writeHead(403).end("private-example");
  });
  let location;
  const { options } = await fixture(t, res => res.writeHead(302, { Location: location }).end());
  for (location of [storage.replace("//", "//private-example@"), "https://[invalid?private-example", `blob:${storage}/private-example`, storage + "/chain", storage + "/error?private-example"]) {
    await assert.rejects(downloadUpdate({ ...options, allowedDownloadOrigins: [storage] }), error =>
      !String(error).includes("private-example") && !error.cause);
    assert.deepEqual(await readdir(options.directory), []);
  }
  assert.deepEqual(visits, ["/chain", "/error?private-example"]);
});

test("a file created while downloading wins and is never replaced", async t => {
  const { options } = await fixture(t, res => {
    writeFile(join(options.directory, release.filename), "existing").then(() => res.end(file));
  });
  await assert.rejects(downloadUpdate(options), /already exists/);
  assert.equal(await readFile(join(options.directory, release.filename), "utf8"), "existing");
  assert.deepEqual(await readdir(options.directory), [release.filename]);
});
