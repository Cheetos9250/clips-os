// Clips OS: same behaviour as the Life OS clip library, plus summary, export and the Life OS service token. Fake data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { handle } from "../src/worker.js";
import { cleanUrl, platformOf, firstUrl } from "../src/clips.js";
import { makeD1 } from "./d1shim.js";

const ME = "me@example.com", SVC = "s".repeat(40);
const aiReturning = (o) => ({ run: async () => ({ response: JSON.stringify(o) }) });
const noNet = async () => { throw new Error("offline"); };
const mk = (db, extra = {}) => ({ DB: db, AUTH_MODE: "dev", DEV_EMAIL: ME, ...extra });
const call = async (env, method, path, body, deps = {}, headers = { "x-requested-with": "clips-os" }, host = "localhost") => {
  const res = await handle(new Request(`http://${host}${path}`, { method, headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body) }), env, {}, deps);
  return { status: res.status, body: await res.json() };
};
const cols = (db, t) => db.raw.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);

test("schema: clips columns are the same as Life OS", () => {
  assert.deepEqual(cols(makeD1(), "clips"), ["id", "user_email", "url", "platform", "title", "author", "thumbnail_url", "caption", "note", "summary", "key_points", "tags", "topic", "ai_status", "status", "created_at", "updated_at", "deleted_at"]);
});

test("clip urls: platform detection, tracking params stripped, local hosts rejected", () => {
  assert.equal(platformOf("vt.tiktok.com"), "tiktok");
  assert.equal(platformOf("youtu.be"), "youtube");
  assert.equal(platformOf("m.facebook.com"), "facebook");
  assert.equal(cleanUrl("http://www.youtube.com/watch?v=abc&si=XYZ&utm_source=x#t"), "https://www.youtube.com/watch?v=abc");
  assert.equal(cleanUrl("https://localhost/x"), null);
  assert.equal(cleanUrl("https://10.0.0.1/x"), null);
  assert.equal(cleanUrl("javascript:alert(1)"), null);
  assert.equal(firstUrl("look https://vt.tiktok.com/ZS123/ fun"), "https://vt.tiktok.com/ZS123/");
});

test("clips: save summarises; duplicate, search, mark done, retry, delete, export", async () => {
  const db = makeD1();
  const fetchImpl = async (u) => {
    if (String(u).startsWith("https://www.tiktok.com/oembed")) return new Response(JSON.stringify({ title: "3 ways to use serum #skincare", author_name: "demo" }), { headers: { "content-type": "application/json" } });
    throw new Error("offline");
  };
  const e = mk(db, { AI: aiReturning({ summary: "Serum in 3 steps", key_points: ["wash", "pat"], tags: ["#skincare"], topic: "Skincare" }) });
  const r = await call(e, "POST", "/api/clips", { url: "share https://www.tiktok.com/@demo/video/1?is_from_webapp=1", note: "try tonight" }, { fetch: fetchImpl });
  assert.equal(r.status, 201);
  assert.equal(r.body.clip.url, "https://www.tiktok.com/@demo/video/1");
  assert.equal(r.body.clip.ai_status, "ok");
  assert.deepEqual(r.body.clip.tags, ["skincare"]);
  assert.equal((await call(e, "POST", "/api/clips", { url: "https://www.tiktok.com/@demo/video/1" }, { fetch: fetchImpl })).status, 409);
  assert.equal((await call(e, "POST", "/api/clips", { url: "not a link" })).status, 400);
  assert.equal((await call(e, "GET", "/api/clips?q=serum")).body.clips.length, 1);
  assert.equal((await call(e, "GET", "/api/clips?q=100%")).body.clips.length, 0);
  const id = r.body.clip.id;
  assert.equal((await call(e, "PATCH", `/api/clips/${id}`, { status: "done" })).body.clip.status, "done");
  const down = mk(db, { AI: { run: async () => { throw new Error("quota"); } } });
  const f = await call(down, "POST", "/api/clips", { url: "https://youtu.be/xyz" }, { fetch: noNet });
  assert.equal(f.body.clip.ai_status, "failed");
  assert.equal((await call(e, "POST", `/api/clips/${f.body.clip.id}/summarize`, {}, { fetch: noNet })).body.clip.ai_status, "ok");
  assert.equal((await call(e, "DELETE", `/api/clips/${id}`, {})).status, 428);
  assert.equal((await call(e, "DELETE", `/api/clips/${id}`, { confirm: true })).status, 200);
  assert.equal((await call(e, "GET", "/api/clips")).body.clips.length, 1);
  assert.equal((await call(e, "GET", "/api/export")).body.clips.length, 2, "export keeps soft-deleted rows");
  assert.ok(db.raw.prepare("SELECT COUNT(*) AS n FROM activity_log").get().n >= 5);
});

test("summary: unwatched now, saved and watched in the last 7 days", async () => {
  const db = makeD1(), e = mk(db, { AI: aiReturning({ summary: "x" }) });
  for (const v of ["a", "b", "c"]) await call(e, "POST", "/api/clips", { url: `https://youtu.be/${v}` }, { fetch: noNet });
  const list = (await call(e, "GET", "/api/clips")).body.clips;
  await call(e, "PATCH", `/api/clips/${list[0].id}`, { status: "done" });
  db.raw.prepare("UPDATE clips SET created_at='2020-01-01T00:00:00Z' WHERE id=?").run(list[1].id);
  assert.deepEqual((({ clips_unwatched, clips_saved_week, clips_watched_week }) => [clips_unwatched, clips_saved_week, clips_watched_week])((await call(e, "GET", "/api/summary")).body), [2, 2, 1]);
});

test("security: closed without Access; browser writes need the header; Life OS token acts as the owner", async () => {
  assert.equal((await call({ DB: makeD1() }, "GET", "/api/clips", undefined, {}, {}, "clips.example")).status, 503);
  const e = mk(makeD1(), { AI: aiReturning({ summary: "x" }) });
  assert.equal((await call(e, "POST", "/api/clips", { url: "https://youtu.be/q" }, { fetch: noNet }, {})).status, 403);
  const prod = { DB: makeD1(), AI: aiReturning({ summary: "x" }), ACCESS_TEAM_DOMAIN: "x.cloudflareaccess.com", ACCESS_AUD: "aud", ALLOWED_EMAIL: ME, CLIPS_SERVICE_TOKEN: SVC };
  const ok = await call(prod, "POST", "/api/clips", { url: "https://youtu.be/tg" }, { fetch: noNet }, { "x-clips-service": `Bearer ${SVC}` }, "clips.example");
  assert.equal(ok.status, 201);
  assert.equal((await call(prod, "GET", "/api/summary", undefined, {}, { "x-clips-service": "Bearer " + "x".repeat(40) }, "clips.example")).status, 401);
});
