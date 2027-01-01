import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { fetchClipMeta } from "../src/clips.js";
import { handle } from "../src/worker.js";
import { makeD1 } from "./d1shim.js";

const EMAIL = "me@example.com";
const ai = { run: async () => ({ response: JSON.stringify({ summary: "x" }) }) };
const envFor = (db, extra = {}) => ({ DB: db, AUTH_MODE: "dev", DEV_EMAIL: EMAIL, AI: ai, ...extra });
const call = async (env, method, path, body) => {
  const response = await handle(new Request(`http://localhost${path}`, {
    method,
    headers: { "content-type": "application/json", "x-requested-with": "clips-os" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }), env, {});
  return { status: response.status, body: await response.json() };
};

test("metadata fetches manually follow at most three checked redirects", async () => {
  const requested = [];
  const result = await fetchClipMeta("https://clips.example/post", "other", async (url, init) => {
    requested.push({ url: String(url), redirect: init.redirect });
    const hop = new URL(url).pathname;
    if (hop === "/post") return new Response(null, { status: 302, headers: { location: "/hop-1" } });
    if (hop === "/hop-1") return new Response(null, { status: 307, headers: { location: "/hop-2" } });
    if (hop === "/hop-2") return new Response(null, { status: 302, headers: { location: "/hop-3" } });
    return new Response('<meta property="og:title" content="Final page">', { headers: { "content-type": "text/html" } });
  });
  assert.equal(result.title, "Final page");
  assert.equal(requested.length, 4);
  assert.ok(requested.every((request) => request.redirect === "manual"));

  const tooMany = [];
  await fetchClipMeta("https://clips.example/post", "other", async (url) => {
    tooMany.push(String(url));
    return new Response(null, { status: 302, headers: { location: `/hop-${tooMany.length}` } });
  });
  assert.equal(tooMany.length, 4);

  const blocked = [];
  await fetchClipMeta("https://clips.example/post", "other", async (url, init) => {
    blocked.push({ url: String(url), redirect: init.redirect });
    return new Response(null, { status: 302, headers: { location: "http://127.0.0.1/admin" } });
  });
  assert.deepEqual(blocked, [{ url: "https://clips.example/post", redirect: "manual" }]);
});

test("POST and PATCH reject JSON values that are not objects", async () => {
  const env = envFor(makeD1());
  for (const method of ["POST", "PATCH"]) {
    for (const value of [undefined, null, [], "text", 7]) {
      const path = method === "PATCH" ? "/api/clips/test-id" : "/api/clips";
      const { status, body } = await call(env, method, path, value);
      assert.equal(status, 400, `${method} ${JSON.stringify(value)}`);
      assert.equal(body.error, "invalid_body");
    }
  }
});

test("weekly watched count uses the watched time, not later edits", async () => {
  const db = makeD1(), env = envFor(db);
  for (const suffix of ["old", "recent"]) {
    await call(env, "POST", "/api/clips", { url: `https://youtu.be/${suffix}` });
  }
  const clips = (await call(env, "GET", "/api/clips")).body.clips;
  for (const clip of clips) await call(env, "PATCH", `/api/clips/${clip.id}`, { status: "done" });

  const [old, recent] = clips;
  db.raw.prepare("UPDATE clip_watch_state SET watched_at=? WHERE clip_id=?").run("2000-01-01T00:00:00.000Z", old.id);
  const recordedAt = db.raw.prepare("SELECT watched_at FROM clip_watch_state WHERE clip_id=?").get(old.id).watched_at;
  await call(env, "PATCH", `/api/clips/${old.id}`, { tags: ["edited later"] });
  assert.equal(db.raw.prepare("SELECT watched_at FROM clip_watch_state WHERE clip_id=?").get(old.id).watched_at, recordedAt);
  assert.equal((await call(env, "GET", "/api/summary")).body.clips_watched_week, 1);

  await call(env, "PATCH", `/api/clips/${recent.id}`, { status: "new" });
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM clip_watch_state WHERE clip_id=?").get(recent.id).n, 0);
});

test("health and identity use APP_VERSION when configured", async () => {
  const env = envFor(makeD1(), { APP_VERSION: "test-build" });
  assert.equal((await call(env, "GET", "/api/health")).body.version, "test-build");
  assert.equal((await call(env, "GET", "/api/me")).body.version, "test-build");
});

test("served HTML has a restrictive CSP with approved cover hosts", async () => {
  const env = { ASSETS: { fetch: async () => new Response("<!doctype html>", { headers: { "content-type": "text/html; charset=utf-8" } }) } };
  const response = await handle(new Request("https://clips.example/"), env, {});
  const csp = response.headers.get("content-security-policy");
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /img-src 'self' data: https:\/\/i\.ytimg\.com/);
  assert.match(csp, /https:\/\/\*\.tiktokcdn\.com/);
  assert.match(csp, /https:\/\/\*\.fbcdn\.net/);
  assert.match(csp, /object-src 'none'/);
});

test("a shared-link query fills the form without submitting a save", async () => {
  const fields = { "#url": { value: "" }, "#note": { value: "" }, "#q": { value: "", addEventListener() {} }, "#list": {
    innerHTML: "", querySelectorAll: () => [], insertAdjacentHTML() {}, addEventListener() {},
  }, "#msg": { textContent: "", className: "" }, "#nNew": { textContent: "" }, "#nDone": { textContent: "" },
    "#addForm": { addEventListener() {} }, "#saveBtn": { disabled: false, textContent: "Save" } };
  const chips = { addEventListener() {} };
  const document = {
    body: {},
    activeElement: null,
    querySelector: (selector) => selector === ".chips" ? chips : fields[selector],
    querySelectorAll: () => [],
  };
  document.activeElement = document.body;
  const fetchCalls = [];
  const context = {
    document,
    location: { search: "?url=https%3A%2F%2Fyoutu.be%2Fexample&note=check+this", pathname: "/" },
    history: { pushState() {}, replaceState() {} },
    URLSearchParams, URL, Map, Date, setTimeout, clearTimeout,
    addEventListener() {},
    fetch: async (path, options) => {
      fetchCalls.push({ path, method: options.method });
      return { type: "basic", ok: true, status: 200, json: async () => ({ clips: [], counts: {} }) };
    },
  };
  vm.runInNewContext(readFileSync(new URL("../public/app.js", import.meta.url), "utf8"), context);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(fields["#url"].value, "https://youtu.be/example");
  assert.equal(fields["#note"].value, "check this");
  assert.ok(fetchCalls.every((request) => request.method === "GET"));
});
