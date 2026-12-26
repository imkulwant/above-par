# Above Par: instructions for agents

Above Par is a personal, installable web app for swing trades on the NSE. It shows chances and exit plans. It never trades and never connects to a broker.

## Start here

1. `docs/PLAN.md` is the approved spec: what the app does.
2. `docs/plans/2026-12-26-above-par.md` is the master plan: how to work, constraints, file map and shared names.
3. `docs/plans/phase-N.md` holds the tasks. `docs/PROGRESS.md` says which one is next. If it is missing, start with Task 0.1.

## Rules that are easy to miss

- Do one task at a time, in order: failing test, code, passing test, commit.
- Stop at every **[HUMAN]** step and at the end of every phase. Ask Kul before every push to `main`.
- This repository is public. Never commit or print the passphrase, an email address, account details, trades, real prices, or a readable list of chances.
- Never look at results for 2026 before Task 3.6.
- Run `npm run verify` before each commit. Never use `--no-verify`, and never weaken a check to pass it.
- `../learn-swedish` and `../day-trader-skill` are read only.
- If the spec and a plan disagree, the spec wins. Stop, and record it in `docs/DECISIONS.md`.

## Commands

See "Commands" in the master plan. Before a commit: `npm run verify`. For screens: `npm run test:e2e`.
