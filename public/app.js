// Clips OS web app. Server text goes through esc(); links are checked before use. Nothing is kept in the browser.
{
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safeUrl = (u) => /^https:\/\//.test(String(u || "")) ? String(u) : "";
const PLATFORM = { youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram", facebook: "Facebook" };
let status = "new", timer = 0, seq = 0, quiet = 0;
const busy = new Map(); // clip id -> running action, so repeated taps send one request

async function api(path, opts = {}) {
  let res, d = null;
  try {
    // redirect "manual": an expired Cloudflare Access session answers with a redirect to its sign-in page.
    res = await fetch(path, { method: opts.method || "GET", credentials: "same-origin", redirect: "manual",
      headers: { "content-type": "application/json", "x-requested-with": "clips-os" }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  } catch { throw new Error("Can't reach Clips. Check your internet and try again."); }
  try { d = await res.json(); } catch {}
  if (res.type === "opaqueredirect" || res.status === 401 || res.status === 403 || (res.ok && !d)) throw Object.assign(new Error("Please sign in again."), { signIn: true });
  if (!d || (!res.ok && res.status !== 409)) throw Object.assign(new Error(d?.message || "Something went wrong. Please try again."), { status: res.status });
  return { ...d, http: res.status };
}
function say(t, err = false) { const m = $("#msg"); m.textContent = t; m.className = "msg" + (err ? " err" : ""); clearTimeout(say.t); say.t = setTimeout(() => (m.textContent = ""), err ? 8000 : 4000); }
const fail = (e) => say(e.message, true);

function card(c) {
  const img = safeUrl(c.thumbnail_url), doing = busy.get(c.id), off = doing ? ' aria-disabled="true"' : "";
  const kp = c.key_points?.length ? `<ul class="kp">${c.key_points.map((k) => `<li>${esc(k)}</li>`).join("")}</ul>` : "";
  const tags = c.tags?.length ? `<div class="tags">${c.tags.map((t) => `<span>#${esc(t)}</span>`).join("")}</div>` : "";
  return `<article class="clip" data-id="${esc(c.id)}" data-status="${esc(c.status)}">
    ${img ? `<img class="thumb" src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
    <div class="body">
      <p class="by">${[PLATFORM[c.platform] || "Link", c.author, c.topic].filter(Boolean).map(esc).join(" · ")}</p>
      <h2>${esc(c.title || c.url)}</h2>
      ${c.note ? `<p class="note">“${esc(c.note)}”</p>` : ""}
      ${c.summary ? `<p class="sum">${esc(c.summary)}</p>` : `<p class="note">No summary yet.</p>`}
      ${kp || tags ? `<details><summary>More</summary>${kp}${tags}</details>` : ""}
      <div class="acts">
        ${safeUrl(c.url) ? `<a class="main" href="${esc(c.url)}" target="_blank" rel="noopener">Open</a>` : ""}
        <button type="button" data-a="toggle"${off}>${c.status === "new" ? "Mark watched" : "Not watched"}</button>
        ${c.ai_status !== "ok" ? `<button type="button" data-a="retry"${off}>${doing === "retry" ? "Summarising…" : "Summarise"}</button>` : ""}
        <button type="button" class="del" data-a="del"${off}>Delete</button>
      </div>
    </div></article>`;
}

// The tab and the search live in the address, so Back, Forward and reload keep them.
function readUrl() {
  const p = new URLSearchParams(location.search), show = p.get("show");
  status = show === "done" ? "done" : show === "all" ? "" : "new";
  $("#q").value = p.get("q") || ""; markTab();
}
function writeUrl(push = false) {
  const q = $("#q").value.trim(), p = new URLSearchParams({ ...(status === "new" ? {} : { show: status || "all" }), ...(q ? { q } : {}) }).toString();
  history[push ? "pushState" : "replaceState"](null, "", location.pathname + (p ? "?" + p : ""));
}
function markTab() { document.querySelectorAll(".chips button").forEach((x) => x.setAttribute("aria-pressed", x.dataset.status === status)); }

/** Loads the current view. A slower, older answer never replaces a newer one. */
async function load(newView = false) {
  const mine = ++seq, q = $("#q").value.trim(), list = $("#list");
  const slow = newView && setTimeout(() => { if (mine === seq) list.innerHTML = `<p class="empty">Loading…</p>`; }, 300);
  try {
    const d = await api(`/api/clips?${new URLSearchParams({ ...(status ? { status } : {}), ...(q ? { q } : {}) })}`);
    if (mine !== seq) return;
    $("#nNew").textContent = d.counts?.new || 0; $("#nDone").textContent = d.counts?.done || 0;
    const open = new Set([...list.querySelectorAll("details[open]")].map((x) => x.closest("[data-id]").dataset.id));
    const at = document.activeElement, atId = at?.closest("#list [data-id]")?.dataset.id, atAct = at?.dataset?.a;
    list.innerHTML = d.clips.map(card).join("") || `<p class="empty">${q ? "Nothing matches." : status === "new" ? "Nothing to watch. Paste a link above." : "No clips here yet."}</p>`;
    if (d.clips.length >= 200) list.insertAdjacentHTML("beforeend", `<p class="empty">Showing the newest 200. Search to find older clips.</p>`); // same limit as src/clips.js
    for (const art of list.querySelectorAll("[data-id]")) {
      if (open.has(art.dataset.id)) art.querySelector("details")?.setAttribute("open", "");
      if (atId === art.dataset.id) art.querySelector(`[data-a="${atAct}"]`)?.focus({ preventScroll: true });
    }
    if (atId && document.activeElement === document.body) list.focus({ preventScroll: true });
  } catch (e) {
    if (mine === seq) list.innerHTML = `<div class="empty" role="alert"><p>${esc(e.message)}</p><button type="button" id="again"${e.signIn ? ' data-sign-in="1"' : ""}>${e.signIn ? "Sign in" : "Try again"}</button></div>`;
  } finally { clearTimeout(slow); }
}
document.querySelector(".chips").addEventListener("click", (e) => {
  const b = e.target.closest("[data-status]"); if (!b || b.dataset.status === status) return;
  clearTimeout(timer); status = b.dataset.status; markTab(); writeUrl(true); load(true);
});
addEventListener("popstate", () => { clearTimeout(timer); readUrl(); load(true); });
$("#q").addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => { writeUrl(); load(); }, 250); });

async function save(url, note) {
  const btn = $("#saveBtn"); btn.disabled = true; btn.textContent = "Saving…";
  try {
    const r = await api("/api/clips", { method: "POST", body: { url, note } });
    const old = r.http === 409 ? r.clip : null, text = note.trim();
    const clash = !!(old?.note && text && text !== old.note);
    if (old && text && !old.note) await api(`/api/clips/${encodeURIComponent(old.id)}`, { method: "PATCH", body: { note: text } });
    say(clash ? "Already saved with another note. Your new note was not added." : old ? "Already saved." : r.clip?.ai_status === "ok" ? "Saved." : "Saved, without a summary.", clash);
    if ($("#url").value === url) $("#url").value = "";
    if ($("#note").value === note && !clash) $("#note").value = "";
    clearTimeout(timer); status = r.clip?.status || "new"; $("#q").value = ""; markTab(); writeUrl(); await load();
  } catch (e) {
    fail(e);
    if (e.status !== 400) history.replaceState(null, "", `${location.pathname}?${new URLSearchParams({ url, note })}`); // a reload or sign-in tries this link again
    if (e.signIn) load();
  } finally { btn.disabled = false; btn.textContent = "Save"; }
}
$("#addForm").addEventListener("submit", (e) => { e.preventDefault(); if (!$("#saveBtn").disabled) save($("#url").value, $("#note").value); });

// A missing or expired cover picture: show the card without it.
$("#list").addEventListener("error", (e) => { if (e.target.matches?.("img.thumb")) e.target.remove(); }, true);
$("#list").addEventListener("click", async (e) => {
  if (e.target.id === "again") { if (e.target.dataset.signIn) location.reload(); else { $("#msg").textContent = ""; load(true); } return; }
  const b = e.target.closest("button[data-a]"), art = e.target.closest("[data-id]");
  if (!b || !art || busy.has(art.dataset.id) || Date.now() < quiet) return;
  const id = art.dataset.id, path = `/api/clips/${encodeURIComponent(id)}`, act = b.dataset.a;
  if (act === "del" && !b.dataset.sure) {
    b.dataset.sure = "1"; b.textContent = "Tap again to delete"; quiet = Date.now() + 500; // a double tap must not delete
    setTimeout(() => { if (!busy.has(id)) { delete b.dataset.sure; b.textContent = "Delete"; } }, 4000);
    return;
  }
  busy.set(id, act); art.querySelectorAll("button").forEach((x) => x.setAttribute("aria-disabled", "true"));
  try {
    if (act === "toggle") {
      const to = art.dataset.status === "new" ? "done" : "new";
      await api(path, { method: "PATCH", body: { status: to } }); say(to === "done" ? "Moved to Watched." : "Moved to To watch.");
    } else if (act === "retry") {
      b.textContent = "Summarising…";
      const r = await api(`${path}/summarize`, { method: "POST", body: {} });
      if (r.clip?.ai_status === "ok") say("Summary added."); else say("Couldn't summarise now. Try again later.", true);
    } else { await api(path, { method: "DELETE", body: { confirm: true } }); say("Deleted."); }
  } catch (err) { fail(err); }
  busy.delete(id); await load();
  quiet = Date.now() + 500; // the next card just moved under the finger
});

// iOS Share Sheet / Shortcut: open https://<clips-os>/?url=<link>&note=<text> and it saves straight away.
// The link stays in the form and the address until it is saved, so a failed save loses nothing.
const qs = new URLSearchParams(location.search);
readUrl(); load();
if (qs.get("url")) { $("#url").value = qs.get("url"); $("#note").value = qs.get("note") || ""; save($("#url").value, $("#note").value); }
}
