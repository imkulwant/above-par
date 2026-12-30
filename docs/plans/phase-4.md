# Phase 4: The full nightly run

**Goal:** every evening after the NSE closes, one command scans the Nifty 500, scores every stock, records the top 10 for each holding time, follows older plans to their end, and publishes files the app accepts.

**Read first:** the master plan, and in the spec "How it works", "Data" with all its subsections, "Data files (contract)" and "The percentages".

**Before you start:** Phases 1 to 3 are done, `engine/model/model.json` exists, and Kul has made the decision at the end of Phase 3.

**Two contract fields that this phase fills for the first time.** Task 1.1 already created them. Task 4.3 confirms it.

| Field | Why |
| --- | --- |
| `latest.resultsChecked: boolean` | Separates "No date announced yet" from "Result dates unavailable" |
| `prices.rows[].leftOn?: string` | The day a stock left the index, so it can stay for 65 more sessions |

---

### Task 4.1: Score a stock

**Files:**
- Create: `engine/swing/score.py`, `engine/tests/test_score.py`
- Read: `engine/tests/fixtures/score_cases.json`, written by Phase 3 with scikit-learn: `{ model, cases: { setups, values, expected: { <hold>: [target, stop, time] } }[] }`

**Interfaces:**
- Consumes: `model.json`.
- Produces: `score(model, setups, values) -> dict[str, dict]`, as in the master plan.

- [x] **Step 1: Write the failing tests**
  1. Method A gives par for all five holding times, whatever the setups are.
  2. Method B with `breakout_20d` (`n` 300, target 0.36) and `reclaim_ma20` (`n` 100, target 0.32) gives target 0.35. `stop`, `time`, `avgR`, `se` and each point of `timeQ` are averaged the same way. `n` is not in the result.
  3. Method B without a setup gives par.
  4. Method C with all coefficients and intercepts 0 gives three equal chances. With `avgRByClass` 1.4, −1.05 and 0.1, `avgR` is 0.15.
  5. Every case in `score_cases.json` matches to 6 decimals.
  6. Very large inputs do not overflow: the three chances still add up to 1.
- [x] **Step 2: Run** `npm run test:engine`. Expected: FAIL, `No module named 'swing.score'`.
- [x] **Step 3: Implement** with `math` only. Subtract the largest value before the softmax.
- [x] **Step 4: Run** `npm run test:engine`. Expected: PASS.
- [x] **Step 5: Commit** `feat(phase-4): score a stock with the model`

---

### Task 4.2: Pick the plans to record

**Files:**
- Create: `engine/swing/record.py`, `engine/tests/test_record.py`

**Interfaces:**
- Consumes: rows and `par` as they will be published, rounded.
- Produces:

```python
SIDE_COST = 0.0015; TOP = 10
def cost_r(limit: float, atr: float) -> float                                  # 2 * SIDE_COST * limit / (2 * atr)
def profit_chance(odds: dict, cost: float) -> float                            # the same formula as chanceOf in the app
def plan_id(entry_date: str, symbol: str, hold: int) -> str
def pick(rows: list[dict], par: dict[str, dict], signal_date: str, entry_date: str) -> list[dict]
```

- [x] **Step 1: Write the failing tests**
  1. `cost_r(1012.5, 25)` is 0.06075.
  2. With the odds and par of Task 5.3 (`timeQ` −0.95 … 1.45), a cost of 0.06075 gives `profit` 0.472065 and `par` 0.453337. A cost of 0.051172 gives 0.473789, the number the app's own test expects.
  3. 12 rows give 50 plans: ranks 1 to 10 for each holding time, all `waiting`, with ids such as `2027-01-12-ALFA-20`.
  4. Equal chances: the higher `avgR` minus cost comes first, then the symbol from A to Z.
  5. A row with `oldSignalDate` is never picked.
- [x] **Step 2: Run** `npm run test:engine`. Expected: FAIL.
- [x] **Step 3: Implement.** `profit` and `par` have 4 decimals. Rank before rounding them.
- [x] **Step 4: Run** `npm run test:engine`. Expected: PASS.
- [x] **Step 5: Commit** `feat(phase-4): pick the top 10 for each holding time`

---

### Task 4.3: Announced result dates

**Files:**
- Create: `engine/swing/events.py`, `engine/tests/test_events.py`, `engine/tests/fixtures/event_calendar.json`
- Modify: `src/domain/contract.test.ts`, and `fixtures/contract/{latest,prices}.json` if a field is missing there

**Interfaces:**
- Consumes: the paced fetch from `engine/swing/http.py`, with the named user agent from Phase 1 and redirects followed.
- Produces: `EVENTS_URL = 'https://www.nseindia.com/api/event-calendar'` and `parse_events(data: bytes, today: str) -> dict[str, str]`, symbol to date.

Items look like `{ "symbol", "company", "purpose", "bm_desc", "date": "12-Jan-2027" }`.

- [x] **Step 1: Write the failing tests**
  1. `12-Jan-2027` becomes `2027-01-12`. Month names are read from a fixed table, not from the computer's language.
  2. "Financial Results", "Financial Results/Dividend" and "Financial Results/Other business matters" count. "Dividend", "Fund Raising" and "Other business matters" do not.
  3. Two meetings for one stock: the earliest that is not before `today`. A past date is dropped.
  4. An HTML page, a list without the expected keys, or an empty list raises `EventsError`.
  5. In Vitest, as a check of Task 1.1 that may pass at once: `LatestSchema` refuses a file without `resultsChecked`, and `PricesSchema` accepts a row with and without `leftOn`.
- [x] **Step 2: Run** `npm run test:engine && npx vitest run src/domain/contract.test.ts`. Expected: FAIL.
- [x] **Step 3: Implement.** Never estimate a date.
- [x] **Step 4: Run both again,** and `npm run check:data -- fixtures/contract`. Expected: PASS.
- [x] **Step 5: Commit** `feat(phase-4): read announced result dates`

---

### Task 4.4: Follow recorded plans

**Files:**
- Modify: `engine/swing/record.py`, `engine/tests/test_record.py`

**Interfaces:**
- Consumes: `trade.follow`, the split and break data of Phase 2.
- Produces:

```python
FINAL = ('closed', 'not_filled', 'void')
def update_plan(plan: dict, bars: dict[str, Bar], sessions: Sequence[str], splits: Sequence[tuple[str, float]],
                breaks: Sequence[tuple[str, str | None]]) -> dict          # breaks: date and 'real' | 'cut' | None
def day_average(outcomes: Sequence[tuple[Outcome, float]]) -> dict | None  # outcome and cost_r -> averageR, profitRate
def month_of(signal_date: str) -> str                                       # 'record-2027-01'
```

**Rules**

- A plan with a final status is returned unchanged. Nothing ever changes `id`, `rank`, `limit`, `stop`, `target`, `profit` or `par`.
- ATR is not in the record. Use `(target − stop) ÷ 5`, which is exact apart from rounding to a tick.
- After a split, Yahoo's bars are in new shares and the plan is in old ones. Divide the plan by the ratio (new shares for one old share) for every split after `signalDate`, follow it, and multiply `fill` and `exit` back.
- Breaks after `signalDate` and up to the exit: `cut` makes the plan `void` and removes its outcome, one that is not classified makes it `paused`, and `real` changes nothing. A paused plan is followed again once the break is classified.
- A stock without any answer tonight leaves its plan as it was. The next run catches up.
- `day_average` uses every scanned stock of that signal day, recalculated from its bars with `make_plan` and `follow`. Only filled trades count, as in Phase 3. The day is added when its last filled trade has closed, or 5 sessions after the last exit date with the trades closed by then.

- [x] **Step 1: Write the failing tests** with a plan of 405 / 380 / 430 (ATR 10), `hold` 5

| Case | Expected |
| --- | --- |
| Entry session not here yet | `waiting` |
| Lowest price 406 in the entry session | `not_filled` |
| Opens at 403, reaches 430 in session 3 | `closed`, fill 403, exit 430, `target`, `r` 1.35, `session` 3 |
| Two sessions so far | `open`, `session` 2, no exit |
| The same trade with a 1:1 bonus (ratio 2) before session 2, bars at half price | the same fill 403, exit 430 and `r` 1.35 |
| Break of kind `cut` on session 2 | `void`, no `r` |
| Break not classified on session 2, later marked `real` | `paused`, then `closed` with `r` 1.35 |
| Break one session after the exit | still `closed` |
| Already `closed`, bars changed since | returned unchanged |
| Averages: `r` 1.35, `r` −1.0, one not filled, cost 0.06075 each | `averageR` 0.11425, `profitRate` 0.5 |

- [x] **Step 2: Run** `npm run test:engine`. Expected: FAIL.
- [x] **Step 3: Implement.**
- [x] **Step 4: Run** `npm run test:engine`. Expected: PASS.
- [x] **Step 5: Commit** `feat(phase-4): follow recorded plans to their end`

---

### Task 4.5: Write the files

**Files:**
- Create: `engine/swing/publish.py`, `engine/tests/test_publish.py`
- Modify: `scripts/check-data.ts`

**Interfaces:**
- Consumes: the calendar from Phase 2. Each row already has its `tick`, from `entry_tick` in Task 4.6.
- Produces:

```python
def market_info(signal_date: str, sessions: Sequence[str], official_until: str, model: dict, per_sek: float,
                index_closes: Sequence[float], share_above_200d: float) -> dict       # markets.NSE
def latest_file(market: dict, scanned: int, rows: list[dict], failed: list[dict], exchange_ok: bool, results_ok: bool) -> dict
def prices_file(rows: list[dict]) -> dict
def write_files(raw: Path, files: dict[str, dict]) -> None
```

- [x] **Step 1: Write the failing tests**
  1. For signal date `2027-01-11`: `entryDate` `2027-01-12` and `lastExitDate` `2027-01-18`, `2027-01-25`, `2027-02-09`, `2027-03-09`, `2027-04-09`. The entry session counts as session 1.
  2. `sessions` holds the last 250, including the signal date, and the next 65.
  3. `provisionalFrom` is the first listed session after `official_until`, and is absent when there is none.
  4. A row without `tick`, or with a `limit`, `stop` or `target` that is not a multiple of it, raises `ValueError`.
  5. Rounding: prices 2 decimals, chances, `avgR`, `se` and `timeQ` 4, `perSek` 4. After rounding, `target + stop + time` is exactly 1, with `time` taking the difference.
  6. `prices` has at most 250 bars per stock, each `[open, high, low, close, volume]` with a whole number for volume, and as many `sessions` as `bars`.
  7. If writing the third file fails, all old files are still complete. `latest` is replaced last.
  8. Output of `latest_file` and `prices_file` for three invented stocks passes `npm run check:data`.
- [x] **Step 2: Run** `npm run test:engine`. Expected: FAIL.
- [x] **Step 3: Implement.** Write each file under a temporary name in the same folder, then rename. In `check-data.ts`, also print the gzipped size of each file and fail when `prices` is above 2.5 MB. The spec expects about 1.2 MB.
- [x] **Step 4: Run** `npm run test:engine && npx vitest run scripts`. Expected: PASS.
- [x] **Step 5: Commit** `feat(phase-4): write latest, prices and the record`

---

### Task 4.6: The whole scan

**Files:**
- Create: `engine/swing/scan.py` (replaces the small Phase 1 job), `engine/tests/test_scan.py`, `engine/tests/fakes.py`

**Interfaces:**
- Consumes: every engine module.
- Produces:

```python
def run(raw: Path, now: datetime, get: Callable[[str], bytes], *, at_least: int = 400,
        breaks: Path = BREAKS, model: Path = MODEL) -> int               # as in Task 1.6. Tests pass a small list and their own files
def main(argv: Sequence[str]) -> int                                    # --raw <folder>
```

  Every request goes through `get`, so tests pass a fake that answers by address. `fakes.py` holds it: `FakeWeb(stocks, until)` with switches for each source.

`run` returns 0 when it wrote new files and also when there was nothing to publish. It returns 1 when it failed. Unless it publishes, it touches no file. The workflow of Task 1.7 needs no more than that: `seal.mjs` leaves unchanged data byte-identical, and the second run repairs a failed deploy.

**Order of steps**

1. The signal date is the last session that ended before `now`. Today counts from 16:00 in India, unless Task 1.8 measured a later time. If `latest` already has that date, print `already published: <date>` and stop with 0.
2. Stock list. If it cannot be read, use the stocks in the previous `latest`. A stock that left gets `leftOn`: it is still fetched and followed, but not ranked, and goes after 65 sessions.
3. NSE daily file and the index. **Late holiday:** there is no NSE file, and neither the index nor the first 10 stocks have a real bar for that day → stop with 0. If those requests failed instead of answering, that is a failure, not a holiday.
4. Prices, one stock at a time. Stop with 1 as soon as more than 30% of the list has failed.
5. When all prices are in, call `thin_sessions`. For each day it returns, fetch `nse_url(day)` once and use `fill_from_nse`. If the NSE answers 404 and the index has no bar either, that day was a holiday: use `calendar.without([day])` for the whole run, so a late holiday stays a holiday on later evenings too. Any other NSE failure leaves the day missing. Then for each stock: drop false bars, compare the signal day, look for breaks, count sessions. The result is a row, or an entry in `failed`.
6. Setups, inputs, odds, tick (`entry_tick`) and plan. `prevOdds` comes from the previous list, only if that was the session before.
7. Result dates. An error sets `resultsChecked` to false and nothing else.
8. Record: update older plans, add averages, add today's 50 plans if their ids are new.
9. Write everything at once, and print one line.

| Reason | In `latest.rows` | In `prices` |
| --- | --- | --- |
| `no_price` | the previous row, with `oldSignalDate` (the first missing day keeps its date) | previous bars |
| `mismatch`, over 0.5% from the NSE | no | bars up to the day before |
| `price_break`, over 20% and not in `breaks.json` | no | yes, with the date in `breaks` |
| `too_new`, under 200 sessions | no | yes |

`breaks` lists only breaks that are `cut` or not classified yet, because the device pauses a trade on every date in it (Task 6.3). A `real` break is not listed.

Only `no_price` and `mismatch` count towards the 30%. If `sec_list.csv` or `SEKINR=X` fails, use the value in the previous `latest`. If the index fails, stop with 1.

- [x] **Step 1: Write the failing tests,** with 20 invented stocks and a fixed `now`
  1. A normal evening: exit 0, files as in the contract, `scanned` 20.
  2. The same evening again: exit 0, every file is byte for byte the same, and no request was made.
  3. A Sunday, and `2027-01-26` (Republic Day): signal date is the last session, which is already published, so nothing changes.
  4. Late holiday: exit 0, no file changed, and "treated as a holiday" in the log. With one single price and volume 0 from Yahoo: the same.
  5. Yahoo misses the day but the NSE file has it: published from the NSE file. On the evening after a late holiday, that holiday is not in `sessions`, and an open plan's `session` did not count it.
  6. 6 of 20 fail: published, 6 old rows with their date. 7 of 20: exit 1, files unchanged.
  7. NSE not reachable: published, `checkedWithExchange` false.
  8. Results calendar off: published, `resultsChecked` false, no row has `resultsOn`.
  9. One stock opens 25% lower: in `failed` as `price_break`, not in `rows`, its date in `breaks`, and its open plan is `paused`. With the break marked `real`, the stock is published and `breaks` is empty.
  10. One stock differs by 0.6% from the NSE: `mismatch`. By 0.4%: published.
  11. One stock left the list: in `prices` with `leftOn`, not in `rows`, gone after 65 sessions.
  12. The log holds no symbol, name, price or chance. Search the output for all 20 symbols.
- [x] **Step 2: Run** `npm run test:engine`. Expected: FAIL.
- [x] **Step 3: Implement.** The log line is: `2027-01-11: scanned 496, published 489, failed 7 (no_price 4, price_break 1, too_new 2), exchange yes, results yes, method B, 431 s`. The repository is public, and so is its log.
- [x] **Step 4: Run** `npm run test:engine`. Expected: PASS.
- [x] **Step 5: Commit** `feat(phase-4): run the whole nightly scan`

---

### Task 4.7: 90 sessions in a row

**Files:**
- Create: `engine/tests/make_sim_fixture.py`, `engine/tests/fixtures/sim_prices.json.gz`, `engine/tests/test_simulation.py`

**Interfaces:**
- Consumes: `run`, `FakeWeb`.
- Produces: the proof that the record is right over time.

- [x] **Step 1: Make the fixture once.** 12 invented stocks and an index, 340 sessions, from a random walk with `random.Random(7)`, named `ALFA` to `MU`. Real prices are never committed. At least one stock has a split and one a missing session in the last 90.
- [x] **Step 2: Write the test.** Run `run` for 90 sessions in order, each time with the bars known that evening. Add a price break in `BETA` on day 30 and a late holiday on day 45. Then check:
  1. Every plan's outcome equals `trade.follow` called directly on the full bars.
  2. Every holding time has at least one plan that is `closed` and one that is `not_filled`.
  3. After each run, no published value of an older plan has changed.
  4. `BETA`'s open plans are `paused` from day 30. After the break is added as `cut`, they are `void`.
  5. Day 45 published nothing, and day 46 continued.
  6. Each finished signal day has exactly one average for each holding time.
- [x] **Step 3: Run** `npm run test:engine`. Expected: PASS, in under a minute. A failure here is a bug in Tasks 4.2 to 4.6. Fix it there, with a small test of its own.
- [x] **Step 4: Commit** `test(phase-4): simulate 90 sessions`

---

### Task 4.8: Remove the probe

**Files:**
- Modify: `engine/swing/scan.py`, `engine/tests/test_scan.py`, `src/domain/contract.ts`, `src/domain/contract.test.ts`, `src/data/dataFiles/{loader,client}.ts`, `src/data/dataFiles/client.test.ts`, `src/features/more/DataStatus.tsx`, `e2e/unlock.spec.ts`, `docs/plans/2026-12-26-above-par.md`
- Remove: `ProbeSchema`, `Probe`, `probe()` in the client, the file name `probe`, `fixtures/contract/probe.json`

**Interfaces:**
- Consumes: `nightly.yml` from Task 1.7. It already runs `swing.scan`, checks the contract before sealing, and stops after 30 minutes. 500 stocks at 0.5 s plus the answer time take about 7 minutes, so it stays as it is.
- Produces: a `data` branch without the probe.

- [x] **Step 1: Write the failing tests.** `run` deletes `.data-raw/probe.json` when it publishes, so `seal.mjs` drops it from the manifest. In the e2e spec, More → Data shows "Prices from Thu 24 Dec" and the count from the example file in the form "489 of 496 stocks", whether the NSE check ran, and whether result dates were read. It shows no chance: those come in Phase 5, with par beside them.
- [x] **Step 2: Run** `npm run test:engine && npx playwright test e2e/unlock.spec.ts`. Expected: FAIL.
- [x] **Step 3: Implement.** Leave `scripts/` alone: `unseal.mjs` must still open the old file once.
- [x] **Step 4: Run** `npm run verify && npm run test:e2e`, then `git grep -il probe -- src fixtures e2e`. Expected: PASS, and no result from the search.
- [x] **Step 5: Commit** `feat(phase-4): publish the full scan every night`. Ask Kul before pushing. The next run removes the encrypted probe file from the `data` branch.

---

### Task 4.9: The first real runs

- [ ] **Step 1:** On the Mac, run `rm -rf .data && npm run scan` after 17:00 Indian time, with your passphrase in `.env`. Expected: exit 0, more than 480 stocks published.
- [ ] **Step 2:** Run `npm run scan` again, with `shasum .data/manifest.json` before and after. Expected: `already published`, and the same sum.
- [ ] **Step 3:** Run `npm run check:data -- .data-raw`. Expected: every file accepted, and `prices` under 2.5 MB. Write the real size in `docs/PROGRESS.md`.
- [x] **Step 4:** Look at each stock in `failed` with `price_break`. Classify it in `engine/data/breaks.json` with its source, as in Phase 2.
  Done on 2026-12-30 from GitHub's runs, before Steps 1 to 3: the one break was `BOSCHLTD`, found again on the Mac with the scan's own steps. Its 1 Feb 2026, filled from the NSE file, is 4 times too high, because Yahoo lists only the split of 23 Dec 2026 and not the bonus.
  Both days were first classified as cuts. Kul then chose to leave such fills out (`docs/DECISIONS.md`, row 15), so the cuts were removed and the stock keeps its whole history.
- [ ] **Step 5:** Commit `docs(phase-4): record the first full runs`

## Phase 4 is done when

- [ ] `npm run verify` and `npm run test:e2e` pass.
- [ ] Running twice for one session changes nothing. (`test_scan` 2, Task 4.9 step 2)
- [ ] A run over 90 sessions of invented prices fills and closes plans correctly for every holding time. (`test_simulation`)
- [ ] A new price break is paused, not published. (`test_scan` 9)
- [ ] A run on a holiday publishes nothing. (`test_scan` 3 and 4)
- [ ] The run publishes with the results calendar off. (`test_scan` 8)
- [ ] The app accepts the output. (`npm run check:data -- .data-raw`, and both devices show the date)
- [ ] Two evenings in a row published by themselves. (`gh run list --workflow nightly.yml --limit 4`)
- [ ] `npm run test:engine` on a machine without numpy or scikit-learn passes, so the nightly run needs only the standard library.
- [ ] Update `docs/PROGRESS.md`, commit `docs(phase-4): record progress`, and stop for Kul.
