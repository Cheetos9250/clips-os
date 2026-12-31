// Summary through OpenRouter, with Workers AI as the backup. Fake data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { summarizeClip } from "../src/clips.js";

const clip = { url: "https://www.tiktok.com/@a/video/1", platform: "tiktok", title: "3 ways to use serum", author: "demo", caption: "wash first", note: null };
const env = (extra = {}) => ({ calls: 0, AI: { async run() { this.n = (this.n || 0) + 1; return { response: JSON.stringify({ summary: "from workers ai", key_points: [], tags: [], topic: "Other" }) }; } }, OPENROUTER_API_KEY: "test-key", OPENROUTER_MODEL: "some/model", ...extra });
const answering = (r, sent = []) => async (url, init) => { assert.match(String(url), /^https:\/\/openrouter\.ai\//); sent.push(JSON.parse(init.body)); return r instanceof Response ? r : Response.json({ choices: [{ message: { content: JSON.stringify(r) } }] }); };

test("OpenRouter is used when its key is set", async () => {
  const sent = [], e = env();
  const r = await summarizeClip(e, clip, answering({ summary: "from openrouter", key_points: ["a"], tags: ["#x"], topic: "Skincare" }, sent));
  assert.equal(r.summary, "from openrouter");
  assert.equal(sent[0].model, "some/model");
  assert.equal(e.AI.n, undefined);
});

test("Workers AI takes over: OpenRouter fails, has no key, or the clip has a private note", async () => {
  assert.equal((await summarizeClip(env(), clip, answering(Response.json({}, { status: 429 })))).summary, "from workers ai");
  const never = async () => { throw new Error("must not call out"); };
  assert.equal((await summarizeClip(env({ OPENROUTER_API_KEY: undefined }), clip, never)).summary, "from workers ai");
  const sent = [];
  assert.equal((await summarizeClip(env(), { ...clip, note: "for my friend" }, answering({ summary: "x" }, sent))).summary, "from workers ai");
  assert.equal(sent.length, 0);
});
