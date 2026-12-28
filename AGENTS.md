# Clips OS — notes for AI agents
- **This repo is public.** Never commit real clip links, notes, emails, Worker URLs, ids or tokens. Tests use fake data only.
- Read `docs/plan.md` (8 steps) and `STATUS.md` in the owner's `second-brain` repo first. Reply to the owner in short Thai; UI in English.
- `clips` columns must match Life OS until the data is copied (a test checks).
- **Deploying** (owner, 30 Nov 2026): the agent may deploy on its own, through the repo's deploy workflow only, when ALL tests pass, the change only adds behaviour (no change to stored data formats) and it tells the owner afterwards what it deployed. **Ask the owner first** for: changing data formats, moving or deleting real data, D1 migrations on production, secrets or keys, config that points at live services, or anything that cannot be undone. Also ask before copying data from Life OS or switching the Telegram bot.
- Run `npm test` before pushing; migrations are add-only.
