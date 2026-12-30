# Above Par

A personal, installable web app for swing trades on the NSE.
Every trading day it ranks about 500 Indian stocks by the chance that a trade ends in profit after your own costs, and gives each one an exit plan.

It never trades and never connects to a broker.
Prices are processed after the close, encrypted, and published with the app on GitHub Pages.
The app decrypts them on the device, and everything personal (costs, trades, portfolio) stays on the device.

**Not investment advice.**

## Install

The app is at `https://imkulwant.github.io/above-par/`.
Unlock it once on each device with the passphrase from the Passwords app.

- iPhone: open it in Safari, then Share, Add to Home Screen.
- Mac: in Safari, File, Add to Dock. In Chrome, Install in the address bar.

Trades, holdings and settings stay on the device where you entered them.
To move them, save a backup in More, Data, and open it on the other device.

## Commands

| Command                                                   | Does                                                                                             |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `npm run dev`                                             | Development server                                                                               |
| `npm run verify`                                          | Lint, types, unit tests, engine tests, build, bundle size and leak scan: run before every commit |
| `npm run test:e2e`                                        | Playwright on iPhone WebKit, desktop WebKit and desktop Chromium                                 |
| `npm run test`                                            | Vitest only                                                                                      |
| `npm run test:engine`                                     | The engine's tests                                                                               |
| `npm run format`                                          | Prettier                                                                                         |
| `npm run make-example`                                    | Writes the invented example files into `fixtures/contract/` and `fixtures/contract-later/`       |
| `npm run example`                                         | Seals the example files into `.data/` and `.data-later/` with the example passphrase             |
| `npm run scan`                                            | The nightly job on the Mac: scan, check and seal into `.data/`                                   |
| `npm run companies`                                       | Refreshes the company figures, as the nightly job does on Fridays                                |
| `npm run check:data -- <folder>`                          | Checks readable files against the contract                                                       |
| `npm run check:prices`                                    | Compares Yahoo with the NSE's file. It uses the network and is never part of `verify`.           |
| `npm run research:setup`, `research:download`, `research` | Research on the Mac only                                                                         |

All commands are in "Commands" in [`docs/plans/2026-12-26-above-par.md`](docs/plans/2026-12-26-above-par.md).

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

## When the nightly run fails

The run starts at 17:17 India time, and again at 20:17 for a session the first one missed.
Until a run publishes, the app keeps the last list and says how old it is.

1. Look at the last two runs: `gh run list --workflow nightly.yml --limit 2`.
2. Read the failed steps: `gh run view <run id> --log-failed`.
   The log gives counts by reason, never a stock, a chance or a plan.
3. Fix the cause:
   - "too many stocks without a price", or "the index did not answer": Yahoo was down. Run it again later.
   - "treated as a holiday. Nothing was published": nothing to fix, unless it was a session. Then add it to `engine/data/holidays.json`.
   - `price_break` in the counts: a stock opened more than 20% from its last close.
     To see which one, unseal the data on the Mac as in the first steps of "Change the passphrase", and look in `failed` of `.data-raw/latest.json`.
     Then classify the break, below.
4. Run it again: `gh workflow run nightly.yml`.

The company figures on Fridays can fail without stopping the list: the app then keeps the week before.

## Classify a price break

An opening price more than 20% from the previous close stops that stock until the break is in `engine/data/breaks.json`.
A session filled from the NSE file that would open such a break is left out instead, because the NSE's price is then on another scale than Yahoo's.
Its plans are paused, not published.

1. Find the cause in the NSE's announcements and in its daily file for that day.
2. Add an entry with `symbol`, `date`, `why` and `source`, and one of two kinds:
   - `real`: a true market move. It stays in the prices.
   - `cut`: a company action or a data error, such as a demerger. Nothing before that day is used, and a plan open that day becomes void.
3. Run `npm run verify`, commit, and run the nightly job again.

## Yearly tasks

- **Holidays.** In December, add next year's holidays from the NSE's circular to `engine/data/holidays.json`, with the circular in `sources`, and move `officialUntil`.
  A test fails when fewer than 10 official sessions remain.
- **Retraining.** Retrain at most every three months, and at least once a year: `npm run research -- --retrain`.
  Then compare its report with the last one before you commit the new `engine/model/`.
- **India's standard charges.** After the budget, or when the broker changes its charges, check `INDIA_STANDARD` in `src/domain/costs.ts` against the broker's charges page, and update its `checkedOn`.
  The app only uses it to fill in the cost form, so saved costs do not change.

## Documents

- [`docs/PLAN.md`](docs/PLAN.md): the spec, what the app does.
- [`docs/plans/`](docs/plans/): the plan, how and in which order.
- [`docs/PROGRESS.md`](docs/PROGRESS.md) and [`docs/DECISIONS.md`](docs/DECISIONS.md).

## Credits

Parts of the engine are adapted from [day-trader-skill](https://github.com/Jakeschincariol/day-trader-skill) by Jake Schincariol, under the MIT licence.
[`engine/THIRD_PARTY.md`](engine/THIRD_PARTY.md) lists what was copied, from which commit, with its licence.

## Licence

MIT, see [`LICENSE`](LICENSE).
