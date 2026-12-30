# Progress

## Current state

- Phase 0 done on 2026-12-27. The app is live at https://imkulwant.github.io/above-par/.
  Kul gave the go-ahead for Phase 1. The [HUMAN] checks of Task 0.8 (install, offline start on both devices, the other two apps unchanged) were not reported in detail.
- Phase 1: Tasks 1.1 to 1.7 done, Task 1.8 Steps 1 to 4 and 7 done.
  - The `data` branch exists, and the nightly job runs on GitHub at 17:17 and 20:17 India time.
  - First run on GitHub on 2026-12-27 (run 52159254541): all six sources answered GitHub's servers, 25 of 25 stocks, NSE check 25 of 25 within 0.5%, Yahoo's last trade 15:38 India time.
  - Step 4: Kul reported that More → Data shows the published data with Yahoo and NSE prices. The report did not say whether both devices were checked.
  - Steps 5, 6 and 8 done on 2026-12-30 (`docs/DECISIONS.md`, row 14): the sources answered GitHub on 28, 29 and 30 Dec, and no bar changed between 16:43 and 17:14. Task 1.9 is not needed.
  - New open item: GitHub started the scheduled runs 7 to 10 hours late, so the data came between 00:43 and 05:27 India time instead of after 17:17. See "Known issues and open items".
- Phase 2 started before Phase 1 was accepted, on Kul's instruction (`docs/DECISIONS.md`, row 6), and is done on 2026-12-27. Task 2.10 (the broker questions) was dropped by Kul (`docs/DECISIONS.md`, row 8).
  - Acceptance checked the same day: 71 engine tests with the 29 rule cases, `npm run check:prices` six PASS lines, 31 breaks with a reason and a source, the engine tests pass in a clean virtual environment, nothing from `.research/` in git, `npm run verify`, and the 25-stock job from scratch (25 of 25, NSE check 25 of 25 within 0.5%).
- Phase 3: Kul gave the go-ahead on 2026-12-27.
  - Task 3.1 done. The frozen cache: `asOf` 2026-12-24, fingerprint `6f93bc434e8046d9277b23c6bbbe7f61da64c8a2f2a948d9b84d00e08eba1ad6`. 496 stocks from 2017-01-02, the seven expected sessions filled from the NSE file, 62 fills left out because they were on another scale than Yahoo (`docs/DECISIONS.md`, row 9). Keep `.research/` until the next training.
  - Task 3.2 done: 878,901 rows of 489 stocks, signal days 2017-10-24 to 2026-12-23. The probe check passes: profit rate at 20 sessions 46.5% at 0.1112% per side, all years, against 46.8% in the spec and 46.4% in the plan's table.
  - Tasks 3.3 to 3.5 done. Task 3.5 found no clearly better exit: at 20 sessions, moving the stop to the fill makes 0.011R less per trade, and a trailing stop 0.023R less, both with the whole 95% range below 0. The rule stays `swing-v1`.
  - Task 3.6 done. The choice was committed first (`feat(phase-3): fix the choice before looking at 2026`), then 2026 was opened once, on 2026-12-27. No method passed all three tests on 2020 to 2025, so the model is method B with `beatsPar: false`. In 2026, B's log loss at 20 sessions was 1.0607 against par's 1.0603.
  - Task 3.7 done. The replay check failed: 17,376 checks of open trades, and the predicted chance of a profit was 2 to 8 points below what happened, more than 5 points in four tenths. The algorithm was not adjusted. Kul decides in Task 3.9 whether Phase 6 shows updated chances.
  - Task 3.8 done: `npm run research` wrote `engine/model/REPORT.md` and `backtest.json`, and two runs gave the same bytes.
  - Task 3.9: Kul chose to continue with chances close to par, and to show updated chances with a note (`docs/DECISIONS.md`, rows 10 and 11). Phase 3 done on 2026-12-28; all acceptance checks passed, including the engine tests in a clean environment without `numpy`.
- Phases 4 to 8: Kul asked for all of them to be built without stopping at each phase (`docs/DECISIONS.md`, row 12).
- Phase 4: Tasks 4.1 to 4.8 done. Task 4.9 (the first real runs on the Mac and on GitHub) and the acceptance list are still open.
  - Task 4.9 Step 4 done on 2026-12-30: the one `price_break` of GitHub's runs was `BOSCHLTD`. Yahoo lists only the split of 23 Dec 2026 and not the bonus, so 1 Feb 2026, filled from the NSE file, was 4 times too high. Both days are now cuts in `engine/data/breaks.json`, and the stock is published again from the run of 31 Dec.
  - Steps 1 to 3 need the passphrase in `.env` on the Mac, which is Kul's to put there.
- Phase 5: Tasks 5.1 to 5.12 built and committed on 2026-12-30. `npm run verify` passes: 208 Vitest tests, 140 engine tests, bundle 158.0 KB of 250 KB.
  - From Task 5.9 the agent does not run the Playwright specs (`docs/DECISIONS.md`, row 13). `today.spec.ts` was run once at three projects before that: 18 of 21 passed. The 3 failures were the holding-time test, which found a real flicker of the switch; the app was fixed, and the test was not run again.
  - Not run yet: `e2e/today.spec.ts`, `stock.spec.ts`, `what-if.spec.ts`, `watchlist.spec.ts`, the new scans in `a11y.spec.ts`, and the whole `npm run test:e2e`. Their steps in `docs/plans/phase-5.md` stay unticked until Kul has run them.
  - Still open for Kul: the acceptance checks by eye and offline, Today in under 2 seconds on the iPhone with real data, the real broker charges on both devices, and whether the list and the plan page read well. Then Phase 6.

- Phase 6: Tasks 6.1 to 6.10 built and committed on 2026-12-30. `npm run verify` passes: 286 Vitest tests, 140 engine tests, bundle 170.6 KB of 250 KB.
  - Unit acceptance checked: every row of the exit table, the rule and the replay against the shared fixtures, and the hand-made portfolio.
  - Not run yet, as in Phase 5 (`docs/DECISIONS.md`, row 13): `e2e/bought.spec.ts`, `trades.spec.ts`, `portfolio.spec.ts`, `backup.spec.ts`, the new tests in `a11y.spec.ts` and `privacy.spec.ts`, the changed imports in `settings.spec.ts`, and the whole `npm run test:e2e`. Their steps in `docs/plans/phase-6.md` stay unticked until Kul has run them.
  - `trades.spec.ts` needs `.data-later/`, which `npm run example` now writes next to `.data/`.
  - Still open for Kul: a backup moved from the Mac to the iPhone, and one paper trade recorded on the iPhone before 20:30 and answered the next day.

- Phase 7: Tasks 7.1 and 7.3 to 7.10 built and committed on 2026-12-30. `npm run verify` passes: 310 Vitest tests, 211 engine tests, bundle 172.9 KB of 250 KB.
  - Engine: `engine/data/financials.csv` (59 lenders, 10 insurers, 29 others), the company figures (`swing.companies`), the grades (`swing.rating`), the Friday step in `nightly.yml` (the job's limit is now 45 minutes), and headlines in the nightly scan (`swing.news`).
  - The test fixture `fundamentals_alfa.json` is one Yahoo answer recorded on 2026-12-30, under the invented symbol ALFA. Its figures are the ones in the plan's examples.
  - The engine's companies file passes the app's contract (checked with the fake answers), and so does a scan with headlines.
  - App: the Company and News tabs, the result dates in Portfolio and on the Company tab.
  - Example data: `companies.json` is now written by `npm run make-example`. DELTA is Delta Bank and EPSILON is Epsilon Insurance, both in Financial Services, so the lender and the insurer of the example are financial companies in the list too. The later list of 15 Jan is an evening without the results calendar: `resultsChecked` is false and no row has a result date.
  - Not run yet (`docs/DECISIONS.md`, row 13): `e2e/company.spec.ts`, `news.spec.ts`, `results.spec.ts`, the new scan in `a11y.spec.ts`, and the whole `npm run test:e2e`. Their steps in `docs/plans/phase-7.md` stay unticked until Kul has run them.
  - Still open for Kul:
    - Task 7.2: read `engine/data/financials.csv`, hardest at `ABCAPITAL`, `AIIL`, `BAJAJFINSV`, `CHOLAHLDNG`, `JIOFIN`, `JMFINANCIL`, `MFSL` and `MOTILALOFS`. The agent then makes the changes and dates the check in `docs/DECISIONS.md`.
    - Task 7.5 Step 5 was checked on GitHub instead, on 2026-12-30. With no companies file yet, that Wednesday's run was due: "488 read, 0 kept, 0 not in financials.csv", and `check:data` accepted all 4 files. The run of 31 Dec should log "not due".
    - Task 7.11: the 15 companies against their annual reports. Step 1, the table from `--show`, also needs a real `.data-raw/latest.json`.
    - The phase checks: a Friday run that published `companies` and a later run that logged "not due", and Company, News and Portfolio opened on the iPhone and the Mac.

- Phase 8: Tasks 8.1 to 8.5 built and committed on 2026-12-30. `npm run verify` passes: 321 Vitest tests, 211 engine tests, bundle 175.1 KB of 250 KB. `APP_VERSION` is `1.0.0-rc.1`.
  - App: the track record sums (`src/domain/trackRecord.ts`), the Track record screen with the backtest apart, the error screen inside the frame so the other screens still open, and the README.
  - Trades now reads every stored trade and checks it. Before, a damaged trade was left out of the list without a word, because the index on the entry date skips it. Today, Portfolio and the sheets still use the plain list.
  - The Trades message without prices is now "Prices could not be loaded, so there is no advice now." The switch on the lock screen no longer slides with motion reduced.
  - Example data: `npm run make-example` writes `record-2026-12` and `record-2027-01`: the 30 closed plans of Task 8.1 over 25 signal days, one plan of each other status, and one closed plan of 1 week.
  - Not run yet (`docs/DECISIONS.md`, row 13): `e2e/record.spec.ts`, `failures.spec.ts`, `keyboard.spec.ts`, the new tests in `a11y.spec.ts`, and the whole `npm run test:e2e`. Task 8.3 Step 2 and Task 8.4 Step 4 say "fix what fails": only what could be seen in the code is fixed. Expect the checks at 200% text to find tables and the holding-time switch too wide at 390 px.
  - Nightly runs, checked with `gh run list --workflow nightly.yml` and the logs: 2026-12-28 and 2026-12-29 were published by the schedule, without help, with the code of Phase 6. Each logged "scanned 496, published 488, failed 8 (price_break 1, too_new 7)". Neither log has a stock, a chance or a plan. The code of Phases 7 and 8 runs from the session of 2026-12-30 on.
  - The first run with this code, on 30 Dec, took 17 minutes: the scan 685 s instead of about 300 s, because of the headlines, and the company figures 5 minutes. The job's limit is 45 minutes.
    That run was started by hand for Task 1.8 Step 5, so 30 Dec does not count towards the ten sessions without help.
  - Still open for Kul:
    - Task 8.6: two weeks of paper trades on both devices, the run of each weekday noted here, three closed trades compared by hand, and the decision on 1.0. The app stays `1.0.0-rc.1` until a clear yes.
    - The phase checks: ten sessions in a row without help, and the three comparisons.

## Known issues and open items

- GitHub starts the scheduled nightly runs 7 to 10 hours late: at 03:13 and 05:27 India time after 28 Dec, and at 00:43 and 03:04 after 29 Dec. The spec expects the data after 17:17, with the evening left for orders. A run started by hand begins at once. How to start it on time is Kul's choice.
- When Yahoo lists a split but not a bonus, a session filled from the NSE file lands on another scale and stops the stock, as with `BOSCHLTD`. Each case is classified by hand. The research download already leaves such a fill out (`docs/DECISIONS.md`, row 9); doing the same in the nightly run would change the spec's rule, so it waits for Kul.

- `npm audit` reports 4 moderate advisories in `glob` and `minimatch`, reached only through `vite-plugin-pwa` and `workbox-build` at build time. The only fix offered is a breaking downgrade of `vite-plugin-pwa`, so it waits for an upstream release.
- Vitest prints Node's `ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.` `learn-swedish` prints it too. Tests that need storage pass their own, so it is harmless.
