# Clips OS — notes for AI agents

## Who, goal, limits, done (read first)

- **Who it is for:** one person, the owner, mostly on an iPad.
- **Goal:** save a video link in one step, get a short summary, and find it again later.
- **Never:** commit real links, notes, emails, ids or tokens; lose a link when saving or summarising fails; do anything the Deploying rule below says to ask about without asking.
- **Before you say a task is done:** open the app in a real browser, click through what you changed for real, and type wrong input on purpose (here: an empty box, text that is not a link, a link from an unsupported site, the same link twice). Check that the message is clear and nothing already saved is lost. Tests passing is not enough. If you could not do this, say so; never claim it works.
- **Open it:** `mkdir -p .wrangler && echo 'export { default } from "../src/worker.js";' > .wrangler/dev-entry.js`, then `npx wrangler d1 migrations apply clips-db --local`, then `npx wrangler dev .wrangler/dev-entry.js --local --var AUTH_MODE:dev --var DEV_EMAIL:dev@example.com` and open http://localhost:8787 (plain `npm run dev` fails for now: the runtime rejects the `VERSION` export in `src/worker.js`). Use fake data only.
- **Skills** (Claude Code and Codex share one set): `design-principles` before choosing how to build, `project-goals` to define success, `empirical-research` when unsure which idea is better. Edit them only in `.agents/skills/`; `.claude/skills/` links there. This file is the only rule file; `CLAUDE.md` links to it.

## Other rules

- **This repo is public.** Never commit real clip links, notes, emails, Worker URLs, ids or tokens. Tests use fake data only.
- Read `docs/plan.md` (8 steps) and `STATUS.md` in the owner's `second-brain` repo first. Reply to the owner in short Thai; UI in English.
- `clips` columns must match Life OS until the data is copied (a test checks).
- **Deploying** (owner, 30 Nov 2026): the agent may deploy on its own, through the repo's deploy workflow only, when ALL tests pass, the change only adds behaviour (no change to stored data formats) and it tells the owner afterwards what it deployed. **Ask the owner first** for: changing data formats, moving or deleting real data, D1 migrations on production, secrets or keys, config that points at live services, or anything that cannot be undone. Also ask before copying data from Life OS or switching the Telegram bot.
- Run `npm test` before pushing; migrations are add-only.
