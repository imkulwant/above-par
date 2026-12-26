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

## Documents

- [`docs/PLAN.md`](docs/PLAN.md): the spec, what the app does.
- [`docs/plans/`](docs/plans/): the plan, how and in which order.
- [`docs/PROGRESS.md`](docs/PROGRESS.md) and [`docs/DECISIONS.md`](docs/DECISIONS.md).

## Licence

MIT, see [`LICENSE`](LICENSE).
