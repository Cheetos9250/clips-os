# Clips OS

Save video links (TikTok, YouTube, Instagram, Facebook) and get a short AI summary. Split out of a personal Life OS.
Cloudflare Worker + D1 + a small web app (own iPad icon). Data lives in D1, never in this repo.

**Status:** steps 1–3 of 8 in [docs/plan.md](docs/plan.md): table, API, web app. Not deployed; clips are still saved in Life OS.

| File | What |
|---|---|
| `migrations/0001_init.sql` | `clips` table, same columns as Life OS (so rows copy across unchanged) + `activity_log` |
| `src/clips.js` | save / list / search / watched / re-summarise / delete (moved from Life OS) |
| `src/ai.js` | Workers AI, Claude or OpenAI; Gemini can watch YouTube links (`GEMINI_API_KEY`) |
| `src/auth.js` | Cloudflare Access JWT; without Access the app stays closed |
| `src/worker.js` | routes, `/api/summary` and `/api/export`, Life OS service token |
| `public/` | web app; `/?url=<link>&note=<text>` saves at once (iOS Shortcut / Share Sheet); a failed save keeps the link in the form. The tab and the search stay in the address (`?show=done`, `?show=all`, `&q=`) |

Secrets (set in Cloudflare / GitHub only, never in this repo): `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `ALLOWED_EMAIL`, `CLIPS_SERVICE_TOKEN`, optional `GEMINI_API_KEY`.

```
npm test
```

Icon: Fluent Emoji 3D (Microsoft, MIT License) https://github.com/microsoft/fluentui-emoji
