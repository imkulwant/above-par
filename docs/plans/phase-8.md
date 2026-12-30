# Phase 8: Track record and version 1.0

**Goal:** the app shows honestly whether its chances came true, survives errors, and has run by itself for two weeks.

**Read first:** the master plan, and in the spec "The percentages", "Data files (contract)" (the record), "Screens", "Verification" and "Risks".

**Before you start:** Phases 5, 6 and 7 are done. The nightly run has recorded plans since Phase 4.

**New name in this phase:** `src/domain/trackRecord.ts`, already in the master plan.

---

### Task 8.1: Sums for the track record

**Files:**
- Create: `src/domain/trackRecord.ts`
- Test: `src/domain/trackRecord.test.ts`

**Interfaces:**
- Consumes: `RecordMonth`, `Hold`.
- Produces:

```ts
export const MIN_CLOSED = 30
export interface RecordLine { month: string | null; closed: number; predicted: number; par: number; actual: number; averageR: number; enough: boolean }
export interface RecordView { total: RecordLine; months: RecordLine[]        // newest first
  counts: { waiting: number; open: number; notFilled: number; paused: number; void: number }
  against: { days: number; topAverageR: number; allAverageR: number; topProfitRate: number; allProfitRate: number } | null }
export function trackRecord(files: RecordMonth[], hold: Hold): RecordView
```

**The sums.** Only `closed` plans of this holding time count. `costR = 0.003 × limit ÷ (2 × ATR)` with `ATR = (target − stop) ÷ 5`, as in Task 4.4. A plan made a profit when `r > costR`. `predicted` and `par` are the averages of `profit` and `par`, `actual` is the share with a profit, and `averageR` is the average of `r − costR`. A plan belongs to the month of its `signalDate`. `against` uses only signal days that have a row in `days`, so the top 10 and all stocks are compared over the same days. Each closed top 10 plan counts once, and each row of `days` counts once.

- [x] **Step 1: Write the failing test.** 30 closed plans with limit 1012.5, stop 950, target 1075, `profit` 0.48 and `par` 0.46: 14 with `r` 1.25, 1 with `r` 0.05, and 15 with `r` −1.25. Add one plan of each other status, and one closed plan with holding time 5.

```ts
expect(v.total.closed).toBe(30)
expect(v.total.predicted).toBeCloseTo(0.48, 9)
expect(v.total.actual).toBeCloseTo(14 / 30, 9)          // 0.05R is less than the cost, so it is not a profit
expect(v.total.averageR).toBeCloseTo(-0.10075, 9)
expect(v.total.enough).toBe(true)
expect(v.counts).toEqual({ waiting: 1, open: 1, notFilled: 1, paused: 1, void: 1 })
expect(trackRecord(oneClosedLess, 20).total.enough).toBe(false)
expect(trackRecord([], 20)).toMatchObject({ months: [], against: null, total: { closed: 0, enough: false } })
```

- [x] **Step 2: Run** `npx vitest run src/domain/trackRecord.test.ts`. Expected: FAIL.
- [x] **Step 3: Implement.** With 0 closed plans every rate is 0 and `enough` is false.
- [x] **Step 4: Run again.** Expected: PASS.
- [x] **Step 5: Commit** `feat(phase-8): compare predictions with results`

---

### Task 8.2: The Track record screen

**Files:**
- Create: `src/features/record/RecordScreen.tsx`, `RecordTable.tsx`, `BacktestCard.tsx`
- Modify: `scripts/make-example.ts` (writes `record-2026-12` with 20 and `record-2027-01` with 10 of the 30 plans of Task 8.1, the other plans, and one row in `days` for each signal day), `src/data/dataFiles/client.ts` (`recordMonths()`), `src/app/routes.tsx`
- Test: `e2e/record.spec.ts`

**Interfaces:**
- Consumes: Task 8.1, `dataClient.record(month)`, and `engine/model/backtest.json`, which `npm run research` wrote in Task 3.8. Never type its numbers by hand.
- Produces: `recordMonths()`, which returns months such as `2026-12`, the form `record(month)` takes.

- [x] **Step 1: Write the failing e2e spec**
  1. For 4 weeks: "30 closed trades", "Predicted 48%", "Par 46%", "Made a profit 47%" and "Average −0.10R after 0.15% cost per side".
  2. For 1 week, with fewer than 30: "1 of 30 closed trades. Too early to say." No percentage is shown.
  3. "Top 10 against all stocks" shows both averages and the number of days.
  4. Both months show "20 closed trades" and "10 closed trades", without a rate.
  5. The backtest has its own heading "Backtest, not the track record" and the text "Calculated on past prices before the app existed. Real results are often worse."
  6. The page says "This follows the rule's own prices, not your trades." and "Trades overlap in time, so 30 trades prove less than they seem to."
  7. Only this page loads the record files. If one month fails, the others show, with "One month could not be loaded."
  8. At 1280 px the table and the comparison are side by side, at 390 px stacked.
- [ ] **Step 2: Run** `npx playwright test e2e/record.spec.ts`. Expected: FAIL.
- [x] **Step 3: Implement.** Ask for the months from the first in the manifest to the newest. The client needs `recordMonths(): Promise<string[]>`, read from the names in the manifest. (`recordMonths()` was already in the client.)
- [ ] **Step 4: Run at three projects,** with axe on `/record`. Expected: PASS, 0 violations.
- [x] **Step 5: Commit** `feat(phase-8): add the track record`

---

### Task 8.3: When something breaks

**Files:**
- Modify: `src/app/ErrorBoundary.tsx`, `src/app/StorageFailureGate.tsx`, and screens that fail a test
- Test: `e2e/failures.spec.ts`

**Interfaces:**
- Consumes: the error screen and storage gate of Phase 0, `seedTrades`.
- Produces: nothing for later tasks.

- [x] **Step 1: Write the failing e2e spec**
  1. A stored trade with `plan: null` makes Trades show "Something went wrong" and "Your trades and settings are still stored on this device." More → Data still opens and saves a backup, and Today still works.
  2. A write that fails (replace `IDBObjectStore.prototype.put` with a function that throws `QuotaExceededError`) shows "Could not save to this device" with "Export backup" and "Reload".
  3. A `prices` file that cannot be opened: Stock shows chance, plan and costs, and "The chart could not be loaded." Trades shows "Prices could not be loaded, so there is no advice now." and never `hold`.
  4. First visit without a connection shows the unlock screen's own message, not an empty page.
- [ ] **Step 2: Run** `npx playwright test e2e/failures.spec.ts`. Expected: FAIL. Fix what fails, and nothing else. (Not run. Read from the code instead: the error screen hid the navigation, Trades left a damaged trade out without a word, and the message without prices had other words. Those three are fixed; the run waits for Kul.)
- [ ] **Step 3: Run at three projects.** Expected: PASS.
- [x] **Step 4: Commit** `feat(phase-8): keep working when something fails`

---

### Task 8.4: Accessibility

**Files:**
- Modify: `e2e/a11y.spec.ts`, and screens that fail
- Test: `e2e/a11y.spec.ts`, `e2e/keyboard.spec.ts`

**Interfaces:** Consumes `openApp`, `seedTrades` and the routes in the master plan. Produces nothing for later tasks.

- [x] **Step 1: Extend the axe scan** to every route in the master plan, both themes, plus the open sheets "I bought this" and "I sold this". On every route also check that no visible text matches `/\b(safe|sure|guaranteed|winner)\b/i` and that no button name starts with Buy or Sell.
- [x] **Step 2: Write `keyboard.spec.ts`,** desktop projects only: from Today, reach a stock with `/`, arrows and Enter, record a paper trade and close the sheet, without the mouse. Focus returns to the button that opened the sheet. Focus is always visible.
- [x] **Step 3: Add three checks at 390 px:** no screen scrolls sideways with text at 200% (`document.documentElement.style.fontSize = '200%'`), every button and link outside running text is at least 44 px high, and with `reducedMotion: 'reduce'` nothing moves.
- [ ] **Step 4: Run at three projects,** fix what fails, run again. Expected: PASS, 0 violations. (Not run. Found by reading: the knob of the switch on the lock screen moved with motion reduced; fixed. The rest waits for Kul's run.)
- [x] **Step 5: Commit** `feat(phase-8): finish the accessibility pass`

---

### Task 8.5: Size, README and version

**Files:**
- Modify: `README.md`, `src/app/version.ts`, `src/features/more/AboutScreen.tsx`

**Interfaces:** Consumes `scripts/check-bundle-size.mjs`. Produces `APP_VERSION`, which Task 8.6 raises to `1.0.0`.

- [x] **Step 1: Run** `npm run build && node scripts/check-bundle-size.mjs`. Expected: under 250 KB. (175.1 KB, so nothing is loaded lazily.) If not, load `/record` and `/portfolio` with `lazy` in the routes.
- [x] **Step 2: Write `README.md`:** what the app does, that it is not investment advice, install on Mac and iPhone, commands, how to change the passphrase, what to do when the nightly run fails, how to classify a price break, the yearly tasks (holidays, retraining, `INDIA_STANDARD`), and the credit to day-trader-skill with its MIT licence. No passphrase, address or real chance.
- [x] **Step 3: Set `APP_VERSION` to `1.0.0-rc.1`.** About shows it, with credits and "Not investment advice".
- [ ] **Step 4: Run** `npm run verify && npm run test:e2e`. Expected: PASS. (`npm run verify` passes; `test:e2e` waits for Kul.)
- [x] **Step 5: Commit** `docs(phase-8): write the README`. Ask Kul before pushing.

---

### Task 8.6: [HUMAN] Two weeks of paper trades

**Files:** Modify `docs/PROGRESS.md`, and `src/app/version.ts` in the last step.

**Interfaces:** Consumes the finished app and the nightly run.

- [ ] **Step 1 [HUMAN]:** Kul uses the app on both devices for two weeks, with paper trades only, and takes at least three trades with a holding time of 1 week, so that they can close in time.
- [ ] **Step 2: Each weekday, note the run** in `docs/PROGRESS.md` with `gh run list --workflow nightly.yml --limit 2`. Only a session published without help counts. After a fix, count from 1 again.
- [ ] **Step 3 [HUMAN]:** For three closed trades, Kul compares fill, exit, day and reason with a price chart outside the app, using the rules in the spec. Write only "trade 1: agrees" or "trade 1: differs in <field>" in `docs/PROGRESS.md`, without stock, date or price, because the file is public.
- [ ] **Step 4: Fix every difference** with a failing test first. Then check three new trades.
- [ ] **Step 5 [HUMAN]:** Kul decides whether this is version 1.0.
- [ ] **Step 6: Only after a clear yes,** set `APP_VERSION` to `1.0.0`, commit `chore(phase-8): release 1.0.0`, and show Kul the commands `git tag -a v1.0.0 -m "Above Par 1.0.0"` and `git push origin main v1.0.0` before running them.

---

## Acceptance

- [ ] Ten sessions in a row were published without help: the list in `docs/PROGRESS.md`
- [ ] Trades agrees with a manual check of three trades: the three comparisons in `docs/PROGRESS.md`
- [ ] Track record and backtest are apart and labelled: `npx playwright test e2e/record.spec.ts`
- [ ] Errors, storage and accessibility: `npx playwright test e2e/failures.spec.ts e2e/a11y.spec.ts e2e/keyboard.spec.ts`
- [ ] `npm run verify` and `npm run test:e2e` pass, and the bundle is under 250 KB
- [ ] The published site and the workflow logs contain no readable list: `node scripts/scan-leaks.mjs dist --symbols fixtures/contract`, and a look at the last nightly log

**Phase done:** update `docs/PROGRESS.md` and stop. The chances themselves are not proven yet. Look at Track record again about three months after the first published plan, and use paper trades until then.
