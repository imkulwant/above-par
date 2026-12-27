# Above Par

A personal, installable web app for swing trades on the NSE.
Every trading day it ranks about 500 Indian stocks by the chance that a trade ends in profit after your own costs, and gives each one an exit plan.

It never trades and never connects to a broker.
Prices are processed after the close, encrypted, and published with the app on GitHub Pages.
The app decrypts them on the device, and everything personal (costs, trades, portfolio) stays on the device.

**Not investment advice.**

## Commands

| Command            | Does                                                                    |
| ------------------ | ----------------------------------------------------------------------- |
| `npm run dev`      | Development server                                                      |
| `npm run verify`   | Lint, types, unit tests, build and bundle size: run before every commit |
| `npm run test:e2e` | Playwright on iPhone WebKit, desktop WebKit and desktop Chromium        |
| `npm run test`     | Vitest only                                                             |
| `npm run format`   | Prettier                                                                |

Later phases add the engine and data commands. See "Commands" in [`docs/plans/2026-12-26-above-par.md`](docs/plans/2026-12-26-above-par.md).

## Change the passphrase

Do this on the Mac when the passphrase may have leaked, or to replace it.
Trades and settings on the devices are not affected.

Read each passphrase with `read -rs`, which does not show it.
Never type a passphrase into a command, because the shell keeps its history.

```bash
git fetch origin data
git worktree add .publish origin/data
rm -rf .data-raw

# The old passphrase:
read -rs ABOVE_PAR_PASSPHRASE && export ABOVE_PAR_PASSPHRASE
node scripts/unseal.mjs .publish .data-raw

# The new passphrase, made with: openssl rand -hex 16 | tr -d '\n' | pbcopy
read -rs ABOVE_PAR_PASSPHRASE && export ABOVE_PAR_PASSPHRASE
node scripts/seal.mjs .data-raw .publish --new-passphrase
unset ABOVE_PAR_PASSPHRASE

git -C .publish add -A
git -C .publish commit -m 'data: new passphrase'
git -C .publish push origin HEAD:data
```

Then, at once:

1. Replace the secret `ABOVE_PAR_PASSPHRASE` on github.com (Settings, Secrets and variables, Actions), and the entry "Above Par" in the Passwords app.
   Until the secret is replaced, the nightly job cannot open the new files.
2. Publish the new files: `gh workflow run deploy.yml`.
   A push from the Mac starts no workflow.
3. Clean up: `git worktree remove .publish`.

Each device then shows "The passphrase was changed" and asks for the new one once.

## Documents

- [`docs/PLAN.md`](docs/PLAN.md): the spec, what the app does.
- [`docs/plans/`](docs/plans/): the plan, how and in which order.
- [`docs/PROGRESS.md`](docs/PROGRESS.md) and [`docs/DECISIONS.md`](docs/DECISIONS.md).

## Licence

MIT, see [`LICENSE`](LICENSE).
