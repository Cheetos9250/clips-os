# Clips OS

Save video links (TikTok, YouTube, Instagram, Facebook) and get a short AI summary. Split out of a personal Life OS.
Cloudflare Worker + D1 + a small web app (own iPad icon). Data lives in D1, never in this repo.

**Status:** steps 1–3 of 8 in [docs/plan.md](docs/plan.md): table, API, web app. The empty database `clips-db` exists (29 Dec 2026, migration `0001`). Not deployed; clips are still saved in Life OS.

| File | What |
|---|---|
| `migrations/0001_init.sql` | `clips` table, same columns as Life OS (so rows copy across unchanged) + `activity_log` |
| `src/clips.js` | save / list / search / watched / re-summarise / delete (moved from Life OS) |
| `src/ai.js` | Workers AI, Claude or OpenAI; Gemini can watch YouTube links (`GEMINI_API_KEY`) |
| `src/openrouter.js` | OpenRouter summary, used first when `OPENROUTER_API_KEY` is set (model: `OPENROUTER_MODEL` in `wrangler.toml`; clips with your own note stay on Workers AI) |
| `src/auth.js` | Cloudflare Access JWT; without Access the app stays closed |
| `src/worker.js` | routes, `/api/summary` and `/api/export`, Life OS service token |
| `public/` | web app; `/?url=<link>&note=<text>` saves at once (iOS Shortcut / Share Sheet); a failed save keeps the link in the form. The tab and the search stay in the address (`?show=done`, `?show=all`, `&q=`) |

Secrets (set in Cloudflare / GitHub only, never in this repo): `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `ALLOWED_EMAIL`, `CLIPS_SERVICE_TOKEN`, optional `GEMINI_API_KEY`, `OPENROUTER_API_KEY`.

```
npm test
```

## Deploy (owner approves first; plan step 4)
1. GitHub → Settings → Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` (same as Life OS), `CLIPS_SERVICE_TOKEN` (new long random value; Life OS gets the same one later), optional `GEMINI_API_KEY`, `OPENROUTER_API_KEY`.
2. Actions → **Deploy** → Run workflow → tick `deploy_production` only. Leave `create_database` off: `clips-db` already exists, and the workflow finds it by name.
3. Cloudflare → Workers → clips-os → workers.dev → turn on **Cloudflare Access** (your email only), then add the GitHub **secrets** `ALLOWED_EMAIL`, `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` (not Variables: this repo's logs are public) and run Deploy again. Until then the API answers 503.
4. Open the app on the iPad → Share → Add to Home Screen. Clips are still saved in Life OS until step 5 (copy) is approved.

Every PR runs the tests and `scripts/secret-scan.mjs` (workflow "Test and secret scan").

Icon: Fluent Emoji 3D (Microsoft, MIT License) https://github.com/microsoft/fluentui-emoji
