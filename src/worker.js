// Clips OS Worker: saved video links (TikTok / YouTube / Instagram / Facebook) with an AI summary.
import { authenticate } from "./auth.js";
import { handleClipsApi } from "./clips.js";

export const VERSION = "0.1.0";
const J = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
const err = (status, code, message) => J({ error: code, message }, status);
const CSP = "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data: https://i.ytimg.com https://*.tiktokcdn.com https://*.tiktokcdn-us.com https://*.fbcdn.net https://*.cdninstagram.com";
const appVersion = (env) => env.APP_VERSION || VERSION;
const SERVICE_RE = /^[A-Za-z0-9_-]{32,200}$/;
const same = (a, b) => { a = String(a || ""); b = String(b || ""); if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const bkkDay = (ms = Date.now()) => new Date(ms + 7 * 3600000).toISOString().slice(0, 10);
const addDays = (day, n) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** Life OS (Telegram bot, Today, Gemini Doc) calls through a service binding with CLIPS_SERVICE_TOKEN; it acts as the owner. */
function serviceAuth(request, env) {
  if (!(SERVICE_RE.test(env.CLIPS_SERVICE_TOKEN || "") && env.ALLOWED_EMAIL)) return null;
  const m = /^Bearer\s+(\S+)$/i.exec(request.headers.get("x-clips-service") || "");
  return m && same(m[1], env.CLIPS_SERVICE_TOKEN) ? { ok: true, email: env.ALLOWED_EMAIL.toLowerCase(), service: true } : null;
}

/** The three numbers Life OS shows (Today and the 7-day summary). Same queries as Life OS life.js. */
export async function clipsSummary(db, email, today = bkkDay()) {
  const weekStartIso = new Date(Date.parse(`${addDays(today, -6)}T00:00:00+07:00`)).toISOString();
  const one = (sql, ...a) => db.prepare(sql).bind(...a).first();
  const [unwatched, saved, watched] = await Promise.all([
    one("SELECT COUNT(*) AS n FROM clips WHERE user_email=? AND deleted_at IS NULL AND status='new'", email),
    one("SELECT COUNT(*) AS n FROM clips WHERE user_email=? AND deleted_at IS NULL AND created_at>=?", email, weekStartIso),
    one("SELECT COUNT(*) AS n FROM clips c JOIN clip_watch_state w ON w.clip_id=c.id AND w.user_email=c.user_email WHERE c.user_email=? AND c.deleted_at IS NULL AND c.status='done' AND w.watched_at>=?", email, weekStartIso)]);
  return { date: today, clips_unwatched: unwatched.n, clips_saved_week: saved.n, clips_watched_week: watched.n };
}

export async function handle(request, env, ctx, deps = {}) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/")) {
    if (!env.ASSETS) return J({ error: "not_found" }, 404);
    const asset = await env.ASSETS.fetch(request);
    if (!/text\/html/i.test(asset.headers.get("content-type") || "")) return asset;
    const headers = new Headers(asset.headers);
    headers.set("content-security-policy", CSP);
    return new Response(asset.body, { status: asset.status, statusText: asset.statusText, headers });
  }
  if (url.pathname === "/api/health") {
    let db = false;
    try { db = !!(await env.DB.prepare("SELECT 1 AS ok").first())?.ok; } catch { db = false; }
    return J({ ok: db, version: appVersion(env) }, db ? 200 : 503);
  }
  const auth = serviceAuth(request, env) || await authenticate(request, env, deps.fetch || fetch);
  if (!auth.ok) return J({ error: auth.why || "unauthorized" }, auth.status || 401);
  const method = request.method, p = url.pathname.split("/").filter(Boolean);
  if (method !== "GET" && !auth.service && request.headers.get("x-requested-with") !== "clips-os") return err(403, "missing_header", "Request blocked.");
  let body = {};
  if (method !== "GET") {
    const raw = await request.text();
    if (raw.length > 100_000) return err(413, "too_big", "Too large.");
    if (raw) { try { body = JSON.parse(raw); } catch { return err(400, "invalid_json", "Invalid JSON."); } }
    if (["POST", "PATCH"].includes(method) && (!raw || !body || typeof body !== "object" || Array.isArray(body)))
      return err(400, "invalid_body", "JSON body must be an object.");
  }
  const db = env.DB, email = auth.email;
  if (p[1] === "me" && method === "GET") return J({ email, version: appVersion(env) });
  if (p[1] === "summary" && method === "GET") return J(await clipsSummary(db, email));
  if (p[1] === "export" && method === "GET")
    return J({ exported_at: new Date().toISOString(), format: "clips-os-export-v1", clips: (await db.prepare("SELECT * FROM clips WHERE user_email=?").bind(email).all()).results });
  if (p[1] === "clips") {
    const res = await handleClipsApi(db, email, env, method, p, body, url, deps);
    if (method !== "GET" && res.status < 300) {
      const id = p[2] || (await res.clone().json().catch(() => ({})))?.clip?.id || null;
      const action = method === "POST" ? (p[3] === "summarize" ? "clip_summarize" : "clip_create") : method === "PATCH" ? "clip_edit" : "clip_delete";
      await db.prepare("INSERT INTO activity_log (id,user_email,at,actor,action,entity_type,entity_id) VALUES (?,?,?,?,?,?,?)")
        .bind("act_" + crypto.randomUUID().replace(/-/g, "").slice(0, 24), email, new Date().toISOString(), auth.service ? "system" : "user", action, "clip", id).run().catch(() => {});
    }
    return res;
  }
  return err(404, "not_found", "Endpoint not found.");
}

export default { fetch: (request, env, ctx) => handle(request, env, ctx) };
