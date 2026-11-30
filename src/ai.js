// AI text completion (Workers AI, Claude or OpenAI). Copied from Life OS src/extract.js unchanged.
export const DEFAULT_WORKERS_AI_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
export function providerOf(env) {
  if (env.AI_PROVIDER) return env.AI_PROVIDER;
  if (env.AI) return "workers-ai";
  if (env.ANTHROPIC_API_KEY) return "claude";
  if (env.OPENAI_API_KEY) return "openai";
  return "none";
}
export function modelOf(env) {
  const p = providerOf(env);
  if (p === "workers-ai") return env.WORKERS_AI_MODEL || DEFAULT_WORKERS_AI_MODEL;
  if (p === "openai") return env.OPENAI_MODEL || "gpt-5-mini";
  if (p === "claude") return env.EXTRACT_MODEL || "claude-haiku-5-5";
  return "none";
}

/** Runs the same prompt on any provider; returns the model's raw text. */
export async function complete(env, system, user, { json = false, maxTokens = 1024, fetchImpl = fetch } = {}) {
  const p = providerOf(env);
  const timeoutMs = Number(env.LLM_TIMEOUT_MS || 25000);
  const withTimeout = (promise) => {
    let t;
    const timer = new Promise((_, rej) => { t = setTimeout(() => rej(Object.assign(new Error("timeout"), { reason: "ai_unreachable" })), timeoutMs); });
    return Promise.race([promise, timer]).finally(() => clearTimeout(t));
  };
  if (p === "workers-ai") {
    const base = { messages: [{ role: "system", content: system }, { role: "user", content: user }], max_tokens: maxTokens, temperature: 0 };
    let out;
    try {
      const useFormat = json && String(env.WORKERS_AI_JSON_MODE ?? "on") !== "off";
      out = await withTimeout(env.AI.run(modelOf(env), useFormat ? { ...base, response_format: { type: "json_object" } } : base));
    } catch (e) {
      if (e?.reason) throw e;
      if (!json) throw Object.assign(new Error(String(e)), { reason: "ai_error" });
      // Some models reject response_format: retry once without it and parse the text.
      try { out = await withTimeout(env.AI.run(modelOf(env), base)); }
      catch (e2) { throw Object.assign(new Error(String(e2)), { reason: e2?.reason || "ai_error" }); }
    }
    const r = out?.response ?? out?.result?.response ?? out;
    return typeof r === "string" ? r : JSON.stringify(r);
  }
  if (p === "claude") {
    if (!env.ANTHROPIC_API_KEY) throw Object.assign(new Error("no key"), { reason: "ai_not_configured" });
    let res;
    try {
      res = await withTimeout(fetchImpl("https://api.anthropic.com/v1/messages", { method: "POST",
        headers: { "content-type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model: modelOf(env), max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] }) }));
    } catch (e) { throw Object.assign(new Error("unreachable"), { reason: e?.reason || "ai_unreachable" }); }
    if (!res.ok) throw Object.assign(new Error(`claude ${res.status}`), { reason: "ai_error" });
    const b = await res.json();
    return (b.content || []).filter((c) => c.type === "text").map((c) => c.text).join("");
  }
  if (p === "openai") {
    if (!env.OPENAI_API_KEY) throw Object.assign(new Error("no key"), { reason: "ai_not_configured" });
    let res;
    try {
      res = await withTimeout(fetchImpl("https://api.openai.com/v1/chat/completions", { method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${env.OPENAI_API_KEY}` },
        body: JSON.stringify({ model: modelOf(env), messages: [{ role: "system", content: system }, { role: "user", content: user }],
          ...(json ? { response_format: { type: "json_object" } } : {}) }) }));
    } catch (e) { throw Object.assign(new Error("unreachable"), { reason: e?.reason || "ai_unreachable" }); }
    if (!res.ok) throw Object.assign(new Error(`openai ${res.status}`), { reason: "ai_error" });
    const b = await res.json();
    return b.choices?.[0]?.message?.content || "";
  }
  throw Object.assign(new Error("no provider"), { reason: "ai_not_configured" });
}

