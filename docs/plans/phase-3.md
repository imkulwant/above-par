# Phase 3: Research, the percentages

**Goal:** one command turns ten years of prices into tested chances, `engine/model/model.json`, and a report in plain English that says whether anything beats par. Then Kul decides.

**Read first:** the master plan, and in the spec "The percentages" with "How they are computed", "The exit strategy", and "What the numbers say today".

**Before you start:** Phase 2 is accepted.

**Rules for this phase**

- **2026 is looked at once.** Until Task 3.6, no code, test, plot or printed line may show a result for a signal day in 2026. Task 3.4 enforces it. The one exception is par over all years in Task 3.2, because the spec already shows it.
- **Every choice below was made before seeing a result.** Do not tune anything: not the pull towards par, not the regularisation, not the inputs, not the cost. If a number turns out badly, it goes in the report as it is.
- Costs in this phase are 0.15% per side, unless a table says otherwise. In R that is `cost_r = 0.15 ÷ 100 × price ÷ ATR`, with the limit as the price when ranking and the fill when counting results.
- A trade makes a profit when `r > cost_r`.
- Nothing from `.research/` is committed. The report shows totals only, never one stock's chance.

| New name | Where |
| --- | --- |
| `npm run research:setup` | `python3 -m venv engine/.venv && engine/.venv/bin/pip install -r engine/research/requirements.txt` |
| `npm run research:download` | `PYTHONPATH=engine python3 -m research.download` |
| `npm run research` | `PYTHONPATH=engine engine/.venv/bin/python -m research.report` |
| `npm run test:research` | `PYTHONPATH=engine engine/.venv/bin/python -m unittest discover -s engine/research/tests -t engine` |

Tests that need `numpy` live in `engine/research/tests/`. They are not part of `verify`, because GitHub's machine has only the standard library. Task 3.1 adds these commands to the master plan.

---

### Task 3.1: Packages and the ten-year download

**Files:**
- Create: `engine/research/requirements.txt`, `engine/research/download.py`, `engine/research/tests/__init__.py`
- Modify: `package.json`, the file map and the command table of the master plan
- Test: `engine/tests/test_download.py`

**Interfaces:**
- Consumes: `get`, `chart_url`, `parse_quotes`, `nse_url`, `parse_nse`, `parse_index`, `parse_bands`, `thin_sessions`, `price_breaks`.
- Produces: `.research/{index.csv, charts/<SYMBOL>.json, nse/<date>.zip, manifest.json}` and

```python
def download(folder: Path, today: str, get: Callable[[str], bytes], *, at_least: int = 400) -> dict   # returns the manifest. at_least: fewest stocks in the list
def load(folder: Path) -> tuple[dict[str, Quotes], list[float], list[str]]        # repaired bars, index closes, sessions
# manifest.json: { asOf, firstSession, lastSession, stocks, failed: [], filledSessions: [], skippedFills: [[symbol, date]], sha256: { <path>: <hash> }, fingerprint }
# skippedFills: fills left out because they would open a break, docs/DECISIONS.md row 9
```

- [x] **Step 1: Write `requirements.txt`.** Newest versions for Python 3.13 on 26 Dec 2026, from PyPI:

```text
numpy==2.5.5
scipy==1.18.1
scikit-learn==1.10.0
joblib
narwhals
threadpoolctl
```

  After installing, replace the last three names with the versions `pip freeze` prints. All of them are BSD or MIT licensed. `pip freeze` also lists `cloudpickle`, which `joblib` needs (BSD-3-Clause).
- [x] **Step 2: Write the failing tests,** with a fake `get` and three invented stocks:
  1. Stopped after stock 2, a second call asks only for stock 3. The result is the same as from one uninterrupted call.
  2. A chart that cannot be parsed is listed in `failed`, is not saved, and is asked for again next time.
  3. More than 2% failed: exit 1 with the count.
  4. A session that 10% or more of the stocks lack is fetched once from the NSE and filled. If the NSE answers 404, the run stops with "`<date>` is not a session. Correct `engine/data/holidays.json`."
  5. An opening gap over 20% that is not in `breaks.json` stops the run and names the stock and the day. Classify it as in Task 2.6.
  6. A complete cache makes no request, and `fingerprint` stays the same. It is the SHA-256 of all hashes in sorted order.
- [x] **Step 3: Run** `npm run test:engine` (FAIL), **implement,** and run again. Expected: PASS. Use `range=10y`. Write each file under a temporary name and rename it. `load` applies `real_bars`, `fill_from_nse` and `after_cut`, in that order.
- [x] **Step 4: Run** `npm run research:setup && npm run research:download`. Expected: about 6 minutes, 496 stocks or close to it, and `filledSessions` with 2019-02-13, 2019-03-29, 2020-02-01, 2024-01-15, 2024-01-20, 2025-03-18 and 2026-02-01. Another date is possible. Look at it before going on.
- [x] **Step 5: Freeze it.** Yahoo's ten years move forward every day, so a new download gives slightly other results. Keep this cache until the next training. Copy `asOf` and `fingerprint` to `docs/PROGRESS.md`.
- [x] **Step 6: Commit** `feat(phase-3): download ten years of prices`

---

### Task 3.2: The dataset

**Files:**
- Create: `engine/research/dataset.py`
- Test: `engine/research/tests/test_dataset.py`

**Interfaces:**
- Consumes: `load`, `new_setups`, `inputs`, `atr14`, `make_plan`, `follow`, `entry_tick`, `on_sessions`.
- Produces: `.research/dataset.npz` and

```python
HOLDS = (5, 10, 20, 40, 60); LABELS = ('target', 'stop', 'time')     # 0, 1, 2
class Data(NamedTuple):
    symbol: ndarray; day: ndarray                    # one row per stock and signal day, sorted by day, then symbol
    x: ndarray                                       # float64, the columns of INPUTS
    limit: ndarray; atr: ndarray
    label: ndarray; r: ndarray; fill: ndarray        # one column per holding time. label -1 = not filled, -2 = not known yet
def rows_for(symbol, quotes, index_closes, sessions) -> list[tuple]
def build(folder: Path) -> Data
```

**A row** exists for each session on which the stock has a price and at least 200 bars up to that day, and a session follows. The plan uses `entry_tick`: the close of the last session before the month of the entry session. Its sessions are the calendar's next `hold + 5`, with `None` where the stock has no price. **The label is −2 when fewer than `hold` sessions follow the signal day,** even if the trade has already ended, because counting only quick endings would distort the result.

- [x] **Step 1: Write the failing tests**

```python
def test_inputs_and_plans_do_not_know_the_future(self):
    quotes, index, sessions = invented(300)                        # 300 sessions of ALFA, from random.Random(5)
    before = rows_for('ALFA', quotes, index, sessions)
    for cut in (210, 250, 290):
        changed = quotes._replace(bars=quotes.bars[:cut] + [b._replace(open=b.open * 3, high=b.high * 3, low=b.low * 3,
                                  close=b.close * 3, volume=7) for b in quotes.bars[cut:]])
        other = index[:cut] + [v * 2 for v in index[cut:]]
        after = rows_for('ALFA', changed, other, sessions)
        for a, b in zip(before, after):
            if a[1] < sessions[cut]:
                self.assertEqual(a[:5], b[:5])                     # symbol, day, inputs, limit, atr
                self.assertTrue(all(isinstance(v, float) for v in a[2]))
```

  Also:
  1. 300 sessions give 100 rows (sessions 200 to 299). With `hold` 20, the last 19 of them have label −2.
  2. A missing price in the entry session gives label −1.
  3. The label, `r` and `fill` of ten rows equal a direct call to `follow`.
  4. Two builds of the same cache give the same bytes in every array.
- [x] **Step 2: Run** `npm run test:research`. Expected: FAIL, `No module named 'research.dataset'`.
- [x] **Step 3: Implement** with one process per core (`multiprocessing`), and sort at the end, so the order never depends on timing.
- [x] **Step 4: Run the tests** (PASS), then build with `PYTHONPATH=engine engine/.venv/bin/python -m research.dataset`. Expected: 850,000 to 900,000 rows in a few minutes.
- [x] **Step 5: Compare with the earlier probes.** They used the same rule, so these numbers are known already and give nothing away. Costs are 0.1112% per side here, all years, all stocks:

| Hold | Target | Stop | Last day | Profit | Average R |
| --- | --- | --- | --- | --- | --- |
| 5 | 7.9% | 14.3% | 77.8% | 46.1% | −0.019 |
| 10 | 18.7% | 28.2% | 53.1% | 46.8% | +0.008 |
| **20** | 32.2% | 42.0% | 25.8% | **46.4%** | +0.043 |
| 40 | 41.8% | 50.6% | 7.7% | 46.1% | +0.074 |
| 60 | 44.4% | 52.9% | 2.7% | 46.0% | +0.083 |

  0.79% of the plans were not filled. This table started at 200 bars and left missing sessions empty. The first probe, in the spec, started at 64 bars and found 46.8% at 20 sessions.
  **The check, as a printed line:** the profit rate at 20 sessions is within 0.5 points of 46.8%. If it is not, stop. Look for the cause in this order: sessions, breaks, missing days, ticks, `follow`. Do not go on with a dataset you cannot explain.
- [x] **Step 6: Commit** `feat(phase-3): build the dataset`

---

### Task 3.3: The three methods

**Files:**
- Create: `engine/research/methods.py`
- Test: `engine/research/tests/test_methods.py`

**Interfaces:**
- Consumes: `Data`.
- Produces: one class for each method, with the same two functions. `Rates` holds one array per field of `Odds`, one row per prediction.

```python
PULL = 5000; ALPHA = 100.0
class Rates(NamedTuple): target; stop; time; timeQ; avgR            # timeQ has 11 columns
def fit(method: str, data: Data, rows: ndarray, hold: int) -> dict  # JSON-ready, the shape of par, setups or regression in model.json
def predict(method: str, fitted: dict, data: Data, rows: ndarray) -> Rates
def profit_chance(rates: Rates, cost_r: ndarray) -> ndarray         # target + time * share of timeQ above cost_r
```

**Only rows with label 0, 1 or 2 are used,** for training and for testing.

| Method | Definition |
| --- | --- |
| A | The share of each label, the mean `r`, and the 0th, 10th … 100th percentile of `r` among label 2 (`numpy.percentile`, linear). Every row gets the same. |
| B | For a setup with `n` training rows, `w = n ÷ (n + 5000)`. Every number is `w × the setup's own + (1 − w) × par`, also `avgR` and each of the 11 points. A row with several new setups gets their average weighted by `n`. A row without one gets par. |
| C | `StandardScaler`, then `LogisticRegression(alpha=100.0, solver='lbfgs', max_iter=1000, tol=1e-6)` on the labels 0, 1, 2. `avgRByClass` is the mean `r` of each label in training, and `avgR = Σ chance × avgRByClass`. `timeQ` is par's. |

Why these constants: 5,000 rows are about one tenth of the most common setup, so rare setups move clearly towards par. Neighbouring days and stocks move together, so 100 rows count as about one independent row, and `alpha=100` is then the usual strength of 1. In scikit-learn 1.10 the old parameter `C` is deprecated: `alpha` is `1 ÷ C`. The `lbfgs` solver uses no random numbers, so it needs no seed.

- [x] **Step 1: Write the failing tests**
  1. A: 10 rows with labels 0, 0, 0, 1, 1, 1, 1, 2, 2, 2 give 0.3, 0.4, 0.3.
  2. B: a setup with `n` 5,000, target rate 0.40 and par 0.30 gives 0.35. With `n` 0 it gives 0.30.
  3. B: two setups with `n` 300 and 100 and targets 0.36 and 0.32 give 0.35, the same case as Task 4.1.
  4. `profit_chance` with target 0.33, time 0.27 and `timeQ` −0.95, −0.62, −0.41, −0.22, −0.05, 0.1, 0.28, 0.47, 0.7, 0.98, 1.45 gives 0.473789 for a cost of 0.051172, the number of the app's own test. Below the lowest point the share is 1. From the highest point on it is 0.
  5. C: on 20,000 invented rows where only `ret20` matters, the coefficient of `ret20` for `target` is the largest of its row, all chances add up to 1, and two fits give identical numbers.
  6. C: `predict` computed from the JSON of `fit` alone equals `predict_proba` to 12 decimals.
- [x] **Step 2: Run** `npm run test:research` (FAIL), **implement,** and run again. Expected: PASS.
- [x] **Step 3: Commit** `feat(phase-3): add par, setups and regression`

---

### Task 3.4: Test year by year

**Files:**
- Create: `engine/research/walkforward.py`
- Test: `engine/research/tests/test_walkforward.py`

**Interfaces:**
- Consumes: `fit`, `predict`, `profit_chance`.
- Produces:

```python
YEARS = (2020, 2021, 2022, 2023, 2024, 2025); HOLDOUT = 2026
def split(data, sessions, year, hold, token: object | None = None) -> tuple[ndarray, ndarray]   # training rows, test rows
def log_loss(rates, labels) -> float                                  # mean of -ln(chance of what happened), 3 outcomes
def top_ten(day, symbol, chance, avg_after_cost) -> ndarray           # rows of the best 10 per day
def month_range(months, totals, counts, draws=1000, seed=1) -> tuple[float, float, float]     # low, high, standard error
def tenths(chance, won) -> list[tuple[int, float, float]]             # count, predicted, actual
def passes(method, results) -> dict[str, bool]
class HoldoutError(Exception)
```

**Definitions**

- **Split.** Test rows are the signal days in `year`. Training rows are those whose last possible exit, session `hold` after the signal day, is before the first session of `year`. That leaves the gap.
- **Top 10.** Sort by chance of profit after costs, then by average result after costs, then by symbol from A to Z. A day needs at least 100 stocks to count.
- **Top 10 against its day:** the mean `r − cost_r` of the ten, minus that of all stocks of that day. Then the mean over all days.
- **Range.** Group the days by month. Draw as many months as there are, with replacement, 1,000 times, with `random.Random(1).choices`. Each draw is `Σ totals ÷ Σ counts`. Sorted, the 26th and the 975th are the 95% range. Their standard deviation (divide by 1,000) is the standard error.
- **Tenths.** All predictions of the six years, sorted by chance, then day, then symbol, cut into ten groups of equal size.
- **Passes,** at 20 sessions: `lossLower` (lower log loss than every simpler method), `topTen` (low end of the range above 0), `calibrated` (at most 3.0 points apart in every tenth).

- [x] **Step 1: Write the failing tests**

```python
def test_months_are_drawn_as_a_whole(self):
    low, high, se = month_range(['2020-01', '2020-02', '2020-03'], [3.0, -1.0, 4.0], [10, 10, 20])
    self.assertAlmostEqual(low, -0.1); self.assertAlmostEqual(high, 0.3); self.assertAlmostEqual(se, 0.0887395, 6)
def test_the_gap(self):
    train, test = split(data, sessions, 2020, 20)
    self.assertLess(max(sessions.index(d) + 20 for d in data.day[train]), sessions.index('2020-01-01'))
    self.assertEqual({d[:4] for d in data.day[test]}, {'2020'})
def test_2026_is_closed(self):
    with self.assertRaisesRegex(HoldoutError, 'Task 3.6'):
        split(data, sessions, 2026, 20)
```

  Also: `log_loss` of three equal chances is 1.098612. `top_ten` breaks ties by average, then symbol. `tenths` of 25 rows gives sizes that differ by at most 1. `passes` returns all three as `False` for method A. An invented method that knows the answer passes all three, and one with random chances does not.
- [x] **Step 2: Run** `npm run test:research` (FAIL), **implement,** and run again. Expected: PASS. `split` raises `HoldoutError` for 2026 unless it is called with the token that only `open_holdout` in Task 3.6 creates.
- [x] **Step 3: Commit** `feat(phase-3): test the methods year by year`

---

### Task 3.5: Other exits, and how far gaps go

**Files:**
- Create: `engine/research/exits.py`
- Test: `engine/research/tests/test_exits.py`

**Interfaces:**
- Produces: `follow_variant(plan, sessions, variant: 'entry_stop' | 'trail') -> Outcome` and `gap_share(data) -> float`.

| Variant | The only difference from `swing-v1` |
| --- | --- |
| `entry_stop` | After a session whose high is at least fill + 2 × ATR (+1R), the stop is the fill, from the next session |
| `trail` | The stop is the higher of the planned stop and (highest close since the entry session − 2 × ATR), from the next session. It never goes down. |

Both watch from session 1, but sell from session 3, like the rule.

- [x] **Step 1: Write the failing tests,** with the plan 1,012.5 / 950 / 1,075, ATR 25, `hold` 20, and `q = [1000, 1010, 990, 1005]`:

| Sessions | `swing-v1` | `entry_stop` | `trail` |
| --- | --- | --- | --- |
| `q`, `[1000, 1055, 995, 1050]`, `[1040, 1045, 999, 1002]` | open | 1000, r 0.0, session 3 | 1000, r 0.0, session 3 |
| `q`, `[1010, 1065, 1005, 1060]`, `[1040, 1045, 1005, 1030]` | open | open | 1010, r 0.2, session 3 |
| `q`, `q`, `[1000, 1005, 949, 960]` | 950, r −1.0 | the same | 955, r −0.9: the highest close was 1,005 |
| `q`, `q`, `[930, 960, 925, 955]` | 930, r −1.4 | the same | the same |

  `entry_stop` also equals `follow` in every case of `fixtures/rule/cases.json` whose highs before the exit stay below fill + 50.
- [x] **Step 2: Run** (FAIL), **implement,** and run again. Expected: PASS.
- [x] **Step 3: Measure** with `PYTHONPATH=engine engine/.venv/bin/python -m research.exits` on the signal days of 2020 to 2025, for 20 and 40 sessions: profit rate and average R after costs, and the difference from `swing-v1` with its month range. `gap_share` is the share of stop exits more than half an ATR below the planned stop.
- [x] **Step 4: Judge by this rule.** A variant is *clearly better* only if its average R is at least 0.02 higher at 20 sessions, and the low end of the range is above 0 at both 20 and 40. **Even then, change nothing.** Report it to Kul in Task 3.8. Another exit is a new rule, `swing-v2`: every chance is computed again, and a trailing stop has to be moved at the broker by hand.
- [x] **Step 5: Commit** `feat(phase-3): compare other exits`

---

### Task 3.6: Choose, look at 2026 once, and write the model

**Files:**
- Create: `engine/research/choose.py`, `engine/model/holdout-2026.json`, `engine/model/model.json`, `engine/tests/fixtures/score_cases.json`
- Test: `engine/research/tests/test_choose.py`, `engine/tests/test_model.py`

**Interfaces:**
- Consumes: everything above.
- Produces:

```python
def config_key(manifest) -> str      # SHA-256 of the data fingerprint, INPUTS, HOLDS, PULL, ALPHA, the cost, breaks.json and holidays.json
def open_holdout(path: Path, key: str, candidates: Sequence[str]) -> object      # the token for split
def choose(results: dict, holdout: dict) -> tuple[str, bool]                      # method, beatsPar
def model_json(data, method, beats_par) -> dict                                   # the master plan's shape
def main() -> int                                                                 # the four steps below, then writes the files
```

**How the choice works**

1. `candidates` are the methods that pass all three tests on 2020 to 2025, in the order C, B.
2. 2026 is opened once, for A, B and the candidates, trained on everything before it with the usual gap. `holdout-2026.json` stores the date, the key, the candidates and the log losses.
3. The first candidate with a lower log loss than every simpler method in 2026 wins, with `beatsPar: true`. If there is none, it is method B with `beatsPar: false`.

- [x] **Step 1: Write the failing tests**
  1. `open_holdout` with no file writes one. With a file and the **same** key it opens again, so the report can be repeated. With **another** key it raises `HoldoutError`: "2026 was already used on `<date>`. New ideas can only be judged on sessions after that report."
  2. `choose`: C passes and wins in 2026 → `('C', True)`. C passes and loses, B passes and wins → `('B', True)`. Nothing passes → `('B', False)`, whatever 2026 says.
  3. `test_model.py`, standard library only: `model.json` has the five holding times everywhere. Every chance triple adds up to 1 within 1e-9. `timeQ` has 11 values that never fall. `setups` has all five names with `n`. `regression` is `null` unless the method is C, and then has 14 inputs in the order of `INPUTS`, 3 × 14 coefficients and 3 intercepts. `beatsPar: true` never comes with method A.
- [x] **Step 2: Run** `npm run test:research` (FAIL), and **implement.** Details:
  - The published model is trained on **all** rows, 2026 included. `trainedTo` is the last signal day used at 20 sessions.
  - `se` is the standard error from `month_range` of the profit rate after costs: for par over all rows, for a setup over its own rows times its `w`, but never below par's, and for C of `actual − predicted` over the test years.
  - `score_cases.json` always holds a fitted C, also when C lost: `{ model, cases }` with 20 invented rows and scikit-learn's chances, in the shape of Task 4.1.
  - Write numbers with 10 significant digits, keys in the order of the master plan, and a line break at the end.
- [x] **Step 3: Before the first real run, commit everything.** The choice must be fixed in git before 2026 is seen: `feat(phase-3): fix the choice before looking at 2026`. The two files in `engine/model/` do not exist yet, so `test_model.py` skips with that reason until step 4.
- [x] **Step 4: Run it once** with the real data, `PYTHONPATH=engine engine/.venv/bin/python -m research.choose`, then `npm run verify`. Expected: PASS, no test skipped.
- [x] **Step 5: Commit** `feat(phase-3): write the model`

---

### Task 3.7: Updated chances for open trades

**Files:**
- Create: `engine/swing/replay.py`, `fixtures/replay/cases.json`, `engine/research/check_replay.py`
- Test: `engine/tests/test_replay.py`

**Interfaces:**
- Consumes: `follow(plan, sessions, filled_at)`.
- Produces, standard library only, and copied by `src/domain/replay.ts` in Task 6.4:

```python
RUNS = 2000; HISTORY = 250; EXTRA = 5
def seed_of(text: str) -> int                     # FNV-1a, 32 bit, over the UTF-8 bytes
def random_from(seed: int) -> Callable[[], float] # mulberry32
def replay(plan, fill, sessions, history, key, runs=RUNS) -> dict     # the shape of Odds
```

**The algorithm. Both languages follow it to the letter.**

```python
M = 0xFFFFFFFF
def seed_of(text):
    h = 2166136261
    for byte in text.encode(): h = ((h ^ byte) * 16777619) & M
    return h
def random_from(seed):
    a = seed & M
    def draw():
        nonlocal a
        a = (a + 0x6D2B79F5) & M; t = a
        t = ((t ^ (t >> 15)) * (t | 1)) & M
        t ^= (t + (((t ^ (t >> 7)) * (t | 61)) & M)) & M
        return ((t ^ (t >> 14)) & M) / 4294967296
    return draw
```

1. `key` is `<planId>|<date of the last session>`, and a plan id is `<entryDate>-<symbol>-<hold>`. One generator, `random_from(seed_of(key))`, serves all runs.
2. From `history` (real bars, oldest first), take the last `m = min(250, len − 1)` pairs of neighbours. For each, four logarithms: open, high, low and close ÷ the previous close.
3. Subtract the mean of the `m` close logarithms from **all four** numbers of every pair.
4. Each run draws exactly `hold + 5 − len(sessions)` times, also when the trade ends early. A draw picks pair `floor(draw × m)`. The new bar is `p × exp(…)` for each of the four, starting from `p` = the last close in `history`, then from the simulated close. Volume is 1. Nothing is rounded.
5. `follow(plan, sessions + simulated, fill)` gives reason and `r`. If it is still open after the 5 extra sessions, count it as `time` at the last close.
6. `target`, `stop` and `time` are shares of the runs. `timeQ` are the 11 percentiles of `r` among `time`, linear, or eleven zeros. `avgR` is the mean `r`. `se = √(p(1 − p) ÷ runs)`, where `p` is the share of runs with `r > 0`.

- [x] **Step 1: Write the failing test**

```python
def test_the_generator(self):
    self.assertEqual([seed_of(s) for s in ('', 'a', 'foobar', '2026-12-28-ALFA-20|2026-12-29')], [2166136261, 3826002220, 3214735720, 944754418])
    draw = random_from(0)
    self.assertEqual([draw() for _ in range(3)], [0.26642920868471265, 0.0003297457005828619, 0.2232720274478197])

def history():
    draw, bars = random_from(7), [(1000.0,) * 4]
    for _ in range(250):
        p = bars[-1][3]
        o = round(p * (1 + (draw() - .5) * .01), 2); c = round(o * (1 + (draw() - .5) * .04), 2)
        h = round(max(o, c) * (1 + draw() * .01), 2); l = round(min(o, c) * (1 - draw() * .01), 2)
        bars.append((o, h, l, c))
    scale = 1000 / bars[-1][3]                     # the last close becomes exactly 1000
    return [Bar(f'h{i}', *(round(x * scale, 2) for x in b), 1000) for i, b in enumerate(bars)]
```

  `history()[-1]` is 1002.61 / 1010.14 / 994.77 / 1000.0. With the plan `Plan(1012.5, 950, 1075, 25, 20)`, fill 1005, and quiet sessions `1000, 1005, 995, 1000`, to 6 decimals:

| Sessions | Key | target | stop | time | avgR | se | timeQ, first, middle, last |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2 quiet | `2026-12-28-ALFA-20\|2026-12-29` | 0.1455 | 0.3035 | 0.551 | −0.065462 | 0.011147 | −1.032451, 0.113201, 1.250599 |
| 15 quiet | `2026-12-28-ALFA-20\|2027-01-15` | 0.0035 | 0.0605 | 0.936 | −0.098589 | 0.011087 | −1.080891, −0.052878, 1.199628 |
| 18 quiet, then `None` | `2026-12-28-ALFA-20\|2027-01-21` | 0 | 0 | 1 | −0.101374 | 0.010828 | −0.602902, −0.098141, 0.362209 |

- [x] **Step 2: Run** `npm run test:engine`. Expected: FAIL, `No module named 'swing.replay'`.
- [x] **Step 3: Implement,** and run again. Expected: PASS.
- [x] **Step 4: Write `fixtures/replay/cases.json`** from these three cases: `{ name, plan, fill, sessions, history, key, runs, expected }[]`, with bars as objects like in `fixtures/rule/cases.json`. The Python test reads the file too, so both languages are held to the same numbers.
- [x] **Step 5: Check it against what really happened** with `PYTHONPATH=engine engine/.venv/bin/python -m research.check_replay`. It takes every 60th signal day from 2020 to 2025 for each stock, `hold` 20, and trades still open after 5, 10 and 15 sessions. It replays each with 500 runs, using only bars up to that session, and compares the chance of `r > 0` with the outcome, in tenths. Expected: a few minutes with one process per core.
  - Every tenth within 5 points: Phase 6 shows updated chances as planned.
  - Otherwise: write the table in the report and ask Kul in Task 3.8 whether Phase 6 shows them at all. Do not adjust the algorithm to fit.
- [x] **Step 6: Commit** `feat(phase-3): replay open trades`

---

### Task 3.8: The report

**Files:**
- Create: `engine/research/report.py`, `engine/model/REPORT.md` and `engine/model/backtest.json` (both generated, never edited by hand)
- Test: `engine/research/tests/test_report.py`

**Interfaces:**
- Consumes: the results of Tasks 3.2 to 3.7.
- Produces: `npm run research`. It builds the dataset if its fingerprint changed, runs everything, and writes `model.json`, `score_cases.json`, `REPORT.md` and `backtest.json`.
- `backtest.json` is what the app shows in Task 8.2: `{ from, to, costPerSide: 0.15, rows: { hold, trades, predicted, actual, par, averageR }[] }`, with one row per holding time for the chosen method's daily top 10, 2020 to 2025, ranked at 0.15% per side. It must not use the names `avgR` or `timeQ`, because the leak scan refuses them in the build.
- `npm run research -- --retrain` is for later, at most every three months, after a new download. It keeps `method` and `beatsPar` from `model.json`, fits again on all rows, and never opens 2026.

**Contents, in this order.** Plain English, short sentences, whole percentages except in tables.

1. **The answer.** One of two sentences: "Method `<B or C>` beat par: its top 10 made `<x>`R more per trade than that day's average stock (95% range `<low>` to `<high>`)." or "Nothing beat par. The app will show chances close to par." Then the highest cost per side at which the top 10 still made money.
2. **Par** for the five holding times and for each year from 2020 to 2025.
3. **The methods:** log loss for each holding time, the three tests with yes or no, and the one look at 2026 with its date.
4. **The setups,** with `n`, own rate, rate after the pull towards par, and range.
5. **Calibration** of the chosen method in tenths.
6. **Results at every cost** from 0% to 0.75% per side in steps of 0.05%, at 20 sessions, 2020 to 2025. The ranking is made again at each cost. Columns: par profit, par average R, top 10 profit, top 10 average R with its range. Below it, the highest cost that still makes money, `100 × Σ r ÷ Σ (fill ÷ ATR)` with the ranking at 0.15%, for par and for the top 10.
7. **Other exits and gaps** from Task 3.5, and the replay check from Task 3.7.
8. **What this cannot say.** Today's 500 members are used for all years, so companies that failed or left are missing, and real results would be somewhat worse. Dividends are ignored. 2026 was partly known. Taxes on profit are not included.
9. **How to repeat it:** `asOf`, fingerprint, config key, package versions, and the earliest date for the next training, three months after `asOf`.

- [ ] **Step 1: Write the failing tests** with invented results: both versions of the answer. 16 rows in the cost table. No symbol of the stock list in the text. No "safe", "sure", "guaranteed" or "winner". The same input gives the same bytes: the report holds no time of day and no running time. `backtest.json` has five rows. With a new fingerprint, a normal run raises `HoldoutError`, while `--retrain` succeeds, keeps `method` and `beatsPar`, and leaves `holdout-2026.json` byte-identical.
- [ ] **Step 2: Run** `npm run test:research` (FAIL), **implement,** and run again. Expected: PASS.
- [ ] **Step 3: Run it twice**

```bash
npm run research && shasum engine/model/* engine/tests/fixtures/score_cases.json > /tmp/first.txt
npm run research && shasum engine/model/* engine/tests/fixtures/score_cases.json | diff /tmp/first.txt - && echo same
```

  Expected: `same`. If scikit-learn differs in the last digits between runs, set `OMP_NUM_THREADS=1` in the npm script. Do not round until it fits.
- [ ] **Step 4: Read the report as Kul would.** Every number needs a unit and something to compare it with.
- [ ] **Step 5: Commit** `feat(phase-3): report what the test found`

---

### Task 3.9: [HUMAN] Decide

- [ ] **Step 1: The agent helps Kul work out the cost per side.** It is the total cost of a trade ÷ (2 × the amount bought) × 100, from the broker's answers and the spec's Costs section. For the spec's example of ₹50,625: without commission ₹127.93, so **0.13%** per side. For the example of a non-resident account ₹549.68, so **0.54%**. Smaller orders cost more.
- [ ] **Step 2: Kul finds that cost in table 6 of `REPORT.md`** and reads the answer at the top.
- [ ] **Step 3: Kul decides, and the agent writes it in `docs/DECISIONS.md`** with the date, whether the method makes money at Kul's cost (yes or no, without the figure, because the file is public), and the reason. Never choose for Kul, and never recommend going on because work has already been done.

| Outcome | What the later phases do |
| --- | --- |
| **A method beats par, and still makes money at Kul's cost** | Phases 4 to 8 as written. `beatsPar` is `true`. |
| **1. Continue with chances close to par** | Phases 4 to 8 as written, with method B. `beatsPar` is `false`, and Today says "These chances are close to par. Treat the order as a rough ranking." No task changes. |
| **2. Test other inputs** | First write the new inputs in `docs/DECISIONS.md`, before computing anything. Train on the data up to this report, and judge only on sessions **after** its `asOf`. At 20 sessions that takes months: a result with fewer than six new months is not enough. Kul also says whether Phases 4 to 8 wait or start with the present model. A new `model.json` fits in later without other changes, unless `INPUTS` changes: then update the master plan, `setups.py` and `score_cases.json`. |
| **3. Stop** | No later phase is built. Write the reason in `docs/PROGRESS.md`. Kul may switch off the nightly run with `gh workflow disable nightly.yml`. The agent does not. |

  A method that beats par but loses money at Kul's cost counts as **not** beating it: Kul then chooses between 1, 2 and 3. A cheaper account may help more than a better method.
- [ ] **Step 4:** If Task 3.5 found a clearly better exit, or the replay check failed, Kul decides about that too, in its own row.

---

## Phase 3 is done when

- [ ] One command reproduces the report exactly: Task 3.8, step 3, prints `same`.
- [ ] It states whether anything beats par, by how much, and how uncertain that is: the first section of `engine/model/REPORT.md`, with a 95% range.
- [ ] No input uses anything after the signal day: `test_inputs_and_plans_do_not_know_the_future` in `npm run test:research`.
- [ ] 2026 was opened once, after the choice was committed: `git log --format='%h %ad %s' -- engine/research/choose.py engine/model/holdout-2026.json` shows the code first.
- [ ] Par at 20 sessions is within 0.5 points of 46.8%, or the report explains the difference.
- [ ] `fixtures/replay/cases.json` and `engine/tests/fixtures/score_cases.json` exist, and `npm run test:engine` passes without `numpy`: `python3 -c "import numpy"` fails on the machine or in the clean environment of Phase 2, and the tests pass there.
- [ ] No price is in the repository: `git ls-files | grep -c '^\.research'` prints `0`.
- [ ] `npm run verify` and `npm run test:research` pass.
- [ ] Kul's decision is in `docs/DECISIONS.md`.
- [ ] Update `docs/PROGRESS.md`, commit `docs(phase-3): record the decision`, and stop for Kul's go-ahead.
