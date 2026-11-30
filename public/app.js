// Clips OS web app. Server text goes through esc(); links are checked before use. Nothing is kept in the browser.
{
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safeUrl = (u) => /^https:\/\//.test(String(u || "")) ? String(u) : "";
let status = "new", timer = 0;

async function api(path, opts = {}) {
  const res = await fetch(path, { method: opts.method || "GET", credentials: "same-origin",
    headers: { "content-type": "application/json", "x-requested-with": "clips-os" }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  let d = {}; try { d = await res.json(); } catch {}
  if (!res.ok && res.status !== 409) { const e = new Error(d.message || d.error || "Something went wrong."); e.status = res.status; throw e; }
  return { status: res.status, ...d };
}
function say(t, err = false) { const m = $("#msg"); m.textContent = t; m.className = "msg" + (err ? " err" : ""); m.hidden = false; clearTimeout(say.t); say.t = setTimeout(() => (m.hidden = true), 4000); }
const fail = (e) => say(e.status === 401 || e.status === 403 ? "Please sign in again (Cloudflare Access)." : e.message, true);

function card(c) {
  const img = safeUrl(c.thumbnail_url);
  return `<article class="clip" data-id="${esc(c.id)}">
    <div class="thumb" ${img ? `style="background-image:url('${esc(img).replace(/'/g, "%27")}')"` : ""}><span class="pf">${esc(c.platform)}</span></div>
    <div class="body">
      <h2>${esc(c.title || c.url)}</h2>
      ${c.author ? `<p class="by">${esc(c.author)}${c.topic ? " · " + esc(c.topic) : ""}</p>` : c.topic ? `<p class="by">${esc(c.topic)}</p>` : ""}
      ${c.note ? `<p class="note">“${esc(c.note)}”</p>` : ""}
      ${c.summary ? `<p class="sum">${esc(c.summary)}</p>` : c.ai_status === "failed" ? `<p class="fail">No summary yet (AI was not available).</p>` : ""}
      ${c.key_points?.length ? `<ul class="kp">${c.key_points.map((k) => `<li>${esc(k)}</li>`).join("")}</ul>` : ""}
      ${c.tags?.length ? `<div class="tags">${c.tags.map((t) => `<span>#${esc(t)}</span>`).join("")}</div>` : ""}
      <div class="acts">
        ${safeUrl(c.url) ? `<a class="main" href="${esc(c.url)}" target="_blank" rel="noopener">Open</a>` : ""}
        <button type="button" data-a="toggle">${c.status === "new" ? "Watched ✓" : "Back to To watch"}</button>
        ${c.ai_status !== "ok" ? `<button type="button" data-a="retry">Summarise again</button>` : ""}
        <button type="button" data-a="del">Delete</button>
      </div>
    </div></article>`;
}
async function load() {
  const q = $("#q").value.trim();
  const d = await api(`/api/clips?${new URLSearchParams({ ...(status ? { status } : {}), ...(q ? { q } : {}) })}`);
  $("#nNew").textContent = d.counts?.new || 0; $("#nDone").textContent = d.counts?.done || 0;
  $("#list").innerHTML = d.clips.map(card).join("") || `<p class="empty">${q ? "Nothing matches." : status === "new" ? "Nothing to watch. Paste a link above." : "No clips here yet."}</p>`;
}
document.querySelector(".chips").addEventListener("click", (e) => {
  const b = e.target.closest("[data-status]"); if (!b) return;
  status = b.dataset.status;
  document.querySelectorAll("[data-status]").forEach((x) => x.setAttribute("aria-pressed", x === b));
  load().catch(fail);
});
$("#q").addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => load().catch(fail), 250); });
async function save(url, note) {
  $("#saveBtn").disabled = true; $("#saveBtn").textContent = "Saving…";
  try {
    const r = await api("/api/clips", { method: "POST", body: { url, note } });
    say(r.status === 409 ? "Already saved." : r.clip?.ai_status === "ok" ? "Saved and summarised ✓" : "Saved ✓ (summary will be retried)");
    $("#url").value = ""; $("#note").value = ""; await load();
  } catch (e) { fail(e); } finally { $("#saveBtn").disabled = false; $("#saveBtn").textContent = "Save"; }
}
$("#addForm").addEventListener("submit", (e) => { e.preventDefault(); save($("#url").value, $("#note").value); });
$("#list").addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-a]"), art = e.target.closest("[data-id]"); if (!b || !art) return;
  const id = encodeURIComponent(art.dataset.id);
  try {
    if (b.dataset.a === "toggle") await api(`/api/clips/${id}`, { method: "PATCH", body: { status: b.textContent.startsWith("Watched") ? "done" : "new" } });
    else if (b.dataset.a === "retry") { b.textContent = "Summarising…"; await api(`/api/clips/${id}/summarize`, { method: "POST", body: {} }); }
    else if (b.dataset.a === "del") {
      if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Tap again to delete"; return; }
      await api(`/api/clips/${id}`, { method: "DELETE", body: { confirm: true } }); say("Deleted");
    }
    await load();
  } catch (err) { fail(err); }
});
// iOS Share Sheet / Shortcut: open https://<clips-os>/?url=<link>&note=<text> and it saves straight away.
const qs = new URLSearchParams(location.search);
if (qs.get("url")) { history.replaceState(null, "", location.pathname); save(qs.get("url"), qs.get("note") || ""); } else load().catch(fail);
}
