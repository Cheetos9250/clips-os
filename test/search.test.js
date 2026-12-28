// Search with a long Thai phrase, and titles that arrive as HTML number codes. Fake data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { handle } from "../src/worker.js";
import { fetchClipMeta } from "../src/clips.js";
import { makeD1 } from "./d1shim.js";

const env = () => ({ DB: makeD1(), AUTH_MODE: "dev", DEV_EMAIL: "me@example.com" });
const call = async (e, method, path, body) => (await handle(new Request("http://localhost" + path, { method, headers: { "content-type": "application/json", "x-requested-with": "clips-os" }, body: body && JSON.stringify(body) }), e, {}, { fetch: async () => { throw new Error("offline"); } })).json();

test("search finds a long Thai phrase and ignores letter case, % and _", async () => {
  const e = env();
  await call(e, "POST", "/api/clips", { url: "https://youtu.be/abc", note: "วิธีทำข้าวผัดกระเพราหมูสับไข่ดาวแบบง่ายๆ At HOME 100%" });
  const find = async (q) => (await call(e, "GET", "/api/clips?q=" + encodeURIComponent(q))).clips.length;
  assert.equal(await find("วิธีทำข้าวผัดกระเพราหมูสับไข่ดาวแบบง่ายๆ"), 1);
  assert.equal(await find("at home 100%"), 1);
  assert.equal(await find("_"), 0);
});

test("titles written as number codes are read, and a broken code does not crash", async () => {
  const html = '<meta property="og:title" content="&#xe02;&#xe49;&#xe32;&#xe27; &#39;ok&#39; &#99999999;">';
  const m = await fetchClipMeta("https://www.instagram.com/p/x", "instagram", async () => new Response(html, { headers: { "content-type": "text/html" } }));
  assert.equal(m.title, "ข้าว 'ok' &#99999999;");
});
