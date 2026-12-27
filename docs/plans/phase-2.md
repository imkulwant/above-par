# Phase 2: Engine core

**Goal:** the engine reads prices it can trust, knows every NSE session, follows the trade rule exactly, and finds the setups. All of it is tested without a network.

**Read first:** the master plan, and in the spec "The trade rule", "Data" with all its subsections, and "How they are computed".

**Before you start:** Phase 1 is accepted. `engine/swing/{types,http,prices,scan}.py` exist, and `../day-trader-skill` is at commit `3d0f4ef`.

**Facts this file relies on.** They were checked on 26 Dec 2026 against the NSE's circulars, its daily files and ten years of Yahoo prices.

- Real prices are never committed, because the repository is public. Tests use invented numbers. The last task checks real ones in `.research/`.
- Every expected number below was computed with a separate script. If your code gives another number, look for the error in the code first.

---

### Task 2.1: Price steps

**Files:**
- Create: `engine/swing/ticks.py`
- Test: `engine/tests/test_ticks.py`

**Interfaces:**
- Produces: `tick_for`, `round_to` and `entry_tick`, as in the master plan.

- [x] **Step 1: Write the failing test**

```python
class TicksTest(unittest.TestCase):
    def test_boundaries(self):
        prices = (249.99, 250, 1000, 1000.05, 5000, 5000.1, 10000, 20000, 20001)
        self.assertEqual([tick_for(p) for p in prices], [0.01, 0.05, 0.05, 0.1, 0.1, 0.5, 0.5, 1.0, 5.0])
    def test_rounding(self):
        self.assertEqual(round_to(1250.185, 0.1, 'down'), 1250.1)
        self.assertEqual(round_to(1015.06, 0.1, 'up'), 1015.1)
        self.assertEqual(round_to(612.375, 0.05, 'nearest'), 612.4)
        for mode in ('nearest', 'down', 'up'):
            self.assertEqual(round_to(1012.5, 0.1, mode), 1012.5)     # already on a step
        with self.assertRaises(ValueError):
            round_to(1, 0.1, 'other')
    def test_the_tick_comes_from_the_month_before_the_entry(self):
        bars = [Bar(d, c, c, c, c, 1) for d, c in (('2026-12-30', 990), ('2026-12-31', 1010), ('2027-01-28', 1020), ('2027-01-29', 995))]
        self.assertEqual(entry_tick(bars[:2], '2027-01-04'), 0.1)      # signal on the last session of December
        self.assertEqual(entry_tick(bars, '2027-01-29'), 0.1)          # still the close of December
        self.assertEqual(entry_tick(bars, '2027-02-01'), 0.05)
        with self.assertRaises(ValueError):
            entry_tick(bars, '2026-12-31')                             # no close before December
```

- [x] **Step 2: Run** `npm run test:engine`. Expected: FAIL, `No module named 'swing.ticks'`.
- [x] **Step 3: Implement.** Count steps as `price ÷ tick`, allow an error of 1e-9 before rounding, round halves up, and return 2 decimals. The table is in the spec. It was checked against [NSE/CMTR/67133](https://nsearchives.nseindia.com/content/circulars/CMTR67133.pdf): a new step applies from the first session of a month and comes from the close of the last session of the month before. Put that link in the module header. Use the table for all ten years, although the NSE had other steps before April 2025.
- [x] **Step 4: Run again.** Expected: PASS.
- [x] **Step 5: Commit** `feat(phase-2): add the NSE price steps`

---

### Task 2.2: The trade rule

**Files:**
- Create: `engine/swing/trade.py`, `fixtures/rule/cases.json`
- Modify: the trade rule section of `docs/plans/2026-12-26-above-par.md`
- Test: `engine/tests/test_trade.py`

**Interfaces:**
- Consumes: `Bar`, `Plan`, `Outcome`, `round_to`.
- Produces: `RULE`, `FIRST_SALE`, `atr14`, `make_plan`, `follow` as in the master plan, with two additions:

```python
def follow(plan, sessions, filled_at: float | None = None) -> Outcome   # filled_at: the real purchase price, as in rule.ts
def rescale(plan: Plan, ratio: float) -> Plan                           # new shares for one old share, not rounded to a tick
```

- [x] **Step 1: Write `fixtures/rule/cases.json`** by running this once from the repository root. Do not commit the script.

```python
import json
q = [1000, 1010, 990, 1005, 1000]          # a quiet session: open, high, low, close, volume
lock = [940, 940, 940, 940, 300]
D = ['2026-01-05', '2026-01-06', '2026-01-07', '2026-01-08', '2026-01-09', '2026-01-12']
W, N = ('waiting', None, None, None, None, None, 0), ('not_filled', None, None, None, None, None, 1)
def opened(fill, n): return ('open', fill, None, None, None, None, n)
def closed(fill, exit_, n, why, r): return ('closed', fill, exit_, D[n - 1], why, r, n)
CASES = [
  ('no session yet', [], W),
  ('fills at the open', [q], opened(1000, 1)),
  ('fills at the limit during the day', [[1020, 1025, 1010, 1015, 1000]], opened(1012.5, 1)),
  ('opens exactly at the limit', [[1012.5, 1020, 1011, 1018, 1000]], opened(1012.5, 1)),
  ('never comes down to the limit', [[1020, 1030, 1012.6, 1025, 1000]], N),
  ('entry session locked at one price', [[1000, 1000, 1000, 1000, 500]], N),
  ('entry session has no price', [None], N),
  ('opens below the stop and is still bought', [[945, 960, 940, 955, 1000]], opened(945, 1)),
  ('stop and target are ignored in sessions 1 and 2', [[1000, 1080, 940, 1005, 1000], [1005, 1080, 940, 1000, 1000], q], opened(1000, 3)),
  ('already below the stop when session 3 opens', [q, [990, 995, 935, 938, 1000], [940, 945, 930, 935, 1000]], closed(1000, 940, 3, 'stop', -1.2)),
  ('already above the target when session 3 opens', [q, [1060, 1085, 1055, 1080, 1000], [1082, 1090, 1070, 1085, 1000]], closed(1000, 1082, 3, 'target', 1.64)),
  ('stop during session 3', [q, q, [1000, 1005, 949, 960, 1000]], closed(1000, 950, 3, 'stop', -1.0)),
  ('low exactly at the stop', [q, q, [1000, 1005, 950, 960, 1000]], closed(1000, 950, 3, 'stop', -1.0)),
  ('target in session 4', [q, q, q, [1040, 1076, 1035, 1070, 1000]], closed(1000, 1075, 4, 'target', 1.5)),
  ('stop and target on the same day', [q, q, [1000, 1080, 945, 1000, 1000]], closed(1000, 950, 3, 'stop', -1.0)),
  ('gap below the stop', [q, q, q, [930, 960, 925, 955, 1000]], closed(1000, 930, 4, 'stop', -1.4)),
  ('gap above the target, then a fall to the stop', [q, q, q, [1090, 1095, 940, 950, 1000]], closed(1000, 1090, 4, 'target', 1.8)),
  ('the last session closes the trade', [q, q, q, q, [1005, 1025, 1000, 1020, 1000]], closed(1000, 1020, 5, 'time', 0.4)),
  ('stop on the last session', [q, q, q, q, [1005, 1025, 945, 1020, 1000]], closed(1000, 950, 5, 'stop', -1.0)),
  ('bought at the limit, sold at the target', [[1020, 1025, 1010, 1015, 1000], q, [1050, 1080, 1045, 1078, 1000]], closed(1012.5, 1075, 3, 'target', 1.25)),
  ('locked below the stop, sold at the next open', [q, q, q, lock, [920, 930, 915, 925, 1000]], closed(1000, 920, 5, 'stop', -1.6)),
  ('locked two days in a row', [q, q, q, lock, [890, 890, 890, 890, 200], [880, 900, 870, 895, 1000]], closed(1000, 880, 6, 'stop', -2.4)),
  ('locked between stop and target changes nothing', [q, q, q, [1040, 1040, 1040, 1040, 300], q], closed(1000, 1005, 5, 'time', 0.1)),
  ('locked on the last session', [q, q, q, q, [1040, 1040, 1040, 1040, 300], [1045, 1050, 1030, 1035, 1000]], closed(1000, 1045, 6, 'time', 0.9)),
  ('locked below the stop on the last session', [q, q, q, q, lock, [930, 935, 920, 925, 1000]], closed(1000, 930, 6, 'stop', -1.4)),
  ('a session without a price still counts', [q, q, None, q, [1005, 1025, 1000, 1020, 1000]], closed(1000, 1020, 5, 'time', 0.4)),
  ('no price on the last session, sold at the next close', [q, q, q, q, None, [960, 965, 940, 962, 1000]], closed(1000, 962, 6, 'time', -0.76)),
  ('no price on the last session and nothing after it', [q, q, q, q, None], opened(1000, 5)),
  ('still open', [q, q, q, q], opened(1000, 4)),
]
fields = ('status', 'fill', 'exit', 'exit_date', 'reason', 'r', 'session')
bars = lambda s: [b and dict(zip(('date', 'open', 'high', 'low', 'close', 'volume'), [d, *b])) for d, b in zip(D, s)]
plan = {'limit': 1012.5, 'stop': 950, 'target': 1075, 'atr': 25, 'hold': 5}
rows = [{'name': n, 'plan': plan, 'sessions': bars(s), 'expected': dict(zip(fields, e))} for n, s, e in CASES]
open('fixtures/rule/cases.json', 'w').write('[\n' + ',\n'.join(json.dumps(r) for r in rows) + '\n]\n')
```

  Expected: 29 cases. A test asserts that number, so none can disappear unnoticed.

- [x] **Step 2: Write the failing test.** Run every case, comparing `r` to 6 decimals and the rest exactly. Then:

```python
def test_plans(self):
    self.assertEqual(make_plan(1000, 25, 0.1, 20), Plan(1012.5, 950.0, 1075.0, 25, 20))
    self.assertEqual(make_plan(1234.5, 31.37, 0.1, 20), Plan(1250.1, 1171.8, 1328.6, 31.37, 20))
    self.assertEqual(make_plan(249.9, 6.13, 0.01, 20), Plan(252.96, 237.64, 268.29, 6.13, 20))
    self.assertEqual(make_plan(612.35, 14.2, 0.05, 20), Plan(619.45, 583.95, 654.95, 14.2, 20))
def test_atr(self):
    bars = [Bar('d', 100, 102, 99, 101, 1)] * 15
    self.assertEqual(atr14(bars), 3.0)
    self.assertAlmostEqual(atr14(bars[:-1] + [Bar('d', 110, 112, 108, 111, 1)]), 3.571429, 6)   # counts the gap
    with self.assertRaises(ValueError):
        atr14(bars[1:])                                              # 14 true ranges need 15 bars
def test_a_split_rescales_the_plan(self):
    self.assertEqual(rescale(Plan(1012.5, 950, 1075, 25, 5), 5), Plan(202.5, 190, 215, 5, 5))
def test_a_real_purchase_price_replaces_the_fill(self):
    never = Bar('2026-01-05', 1020, 1030, 1012.6, 1025, 1000)
    self.assertEqual(follow(PLAN, [never], 1012.5)[:2] + follow(PLAN, [never], 1012.5)[-1:], ('open', 1012.5, 1))
def test_the_five_holding_times_share_one_path(self):
    calm = [Bar(f'd{i}', 1000, 1010, 990, 1005, 1000) for i in range(1, 61)]
    for hold in (5, 10, 20, 40, 60):
        self.assertEqual(follow(PLAN._replace(hold=hold), calm)[3:], (f'd{hold}', 'time', 0.1, hold))
```

- [x] **Step 3: Run** `npm run test:engine`. Expected: FAIL, `No module named 'swing.trade'`.
- [x] **Step 4: Implement.** `follow` does this, in this order:
  1. No sessions: `waiting`, `session` 0.
  2. Session 1 without a price or locked: `not_filled`. Open at or below the limit: filled at the open. Low at or below it: filled at the limit. Otherwise `not_filled`. With `filled_at`, skip all of this and use it as the fill.
  3. Then for every session `n`, starting at 1:
     - **No price:** if `n ≥ hold` and no sale is waiting, a sale at the next *close* starts waiting, reason `time`. Go to the next session.
     - **A sale is waiting and the session is not locked:** sell at its open, or at its close if it was waiting for a close.
     - **From session 3, nothing waiting.** Locked at or below the stop, or at or above the target: a sale at the next *open* starts waiting, with that reason. Not locked, first match wins: open ≤ stop, open ≥ target (both exit at the open), low ≤ stop (exit at the stop), high ≥ target (exit at the target).
     - **`n ≥ hold`:** locked, a sale at the next open waits, and keeps its reason if it had one. Otherwise exit at the close, reason `time`.
  4. Out of sessions: `open`, with `session` the number of sessions given.
- [x] **Step 5: Add both signatures to the master plan,** (they were already there) then run `npm run verify`. Expected: PASS.
- [x] **Step 6: Commit** `feat(phase-2): add the trade rule swing-v1`

---

### Task 2.3: The calendar

**Files:**
- Create: `engine/swing/calendar.py`, `engine/data/holidays.json`
- Test: `engine/tests/test_calendar.py`, `engine/tests/test_calendar_horizon.py`

**Interfaces:**
- Produces:

```python
class Calendar:
    official_until: str                                   # '2027-12-31'
    @classmethod
    def load(cls, path: Path = HOLIDAYS) -> 'Calendar'
    def is_session(self, day: str) -> bool
    def between(self, first: str, last: str) -> list[str] # both included
    def after(self, day: str, n: int) -> str              # nth session after day: 1 = entry session, hold = last exit
    def last_ended(self, now: datetime) -> str            # today counts from 16:00 in India
    def official_left(self, day: str) -> int              # official sessions after day
    def without(self, days: Iterable[str]) -> 'Calendar'  # for a holiday found by the nightly job
```

- [x] **Step 1: Write `holidays.json`** with exactly these lists

```text
officialUntil   2027-12-31
sources         NSE/CMTR/71775 (2026), NSE/CMTR/72260 (15 Jan 2026), NSE/CMTR/72349 (1 Feb 2026), NSE/CMTR/76941 (8 Nov 2026), NSE/CMTR/78111 (2027)
holidays 2027   01-26 03-10 03-22 03-26 04-14 04-15 04-19 05-17 06-16
holidays 2026   01-15 01-26 03-03 03-26 03-31 04-03 04-14 05-01 05-28 06-26 09-14 10-02 10-20 11-10 11-24 12-25
holidays 2025   02-26 03-14 03-31 04-10 04-14 04-18 05-01 08-15 08-27 10-02 10-22 11-05 12-25
holidays 2024   01-22 01-26 03-08 03-25 03-29 04-11 04-17 05-01 05-20 06-17 07-17 08-15 10-02 11-15 11-20 12-25
holidays 2023   01-26 03-07 03-30 04-04 04-07 04-14 05-01 06-29 08-15 09-19 10-02 10-24 11-14 11-27 12-25
holidays 2022   01-26 03-01 03-18 04-14 04-15 05-03 08-09 08-15 08-31 10-05 10-26 11-08
holidays 2021   01-26 03-11 03-29 04-02 04-14 04-21 05-13 07-21 08-19 09-10 10-15 11-05 11-19
holidays 2020   02-21 03-10 04-02 04-06 04-10 04-14 05-01 05-25 10-02 11-16 11-30 12-25
holidays 2019   03-04 03-21 04-17 04-19 04-29 05-01 06-05 08-12 08-15 09-02 09-10 10-02 10-08 10-21 10-28 11-12 12-25
holidays 2018   01-26 02-13 03-02 03-29 03-30 05-01 08-15 08-22 09-13 09-20 10-02 10-18 11-08 11-23 12-25
holidays 2017   01-26 02-24 03-13 04-04 04-14 05-01 06-26 08-15 08-25 10-02 10-20 12-25
extraSessions   2020-02-01 2024-01-20 2025-02-01 2026-02-01
shortSessions   2017-10-19 2018-11-07 2019-10-27 2020-11-14 2021-11-04 2022-10-24 2023-11-12 2024-03-02 2024-05-18
                2024-11-01 2025-10-21 2026-11-08 2027-10-29
```

  In the file, dates are written in full, grouped as `{ "officialUntil", "sources", "holidays": [], "extraSessions": [], "shortSessions": [] }`. Holidays on a Saturday or Sunday are left out. The dates up to 2025 come from the data: Yahoo has no prices on them, and the NSE has no daily file. A short session is a Diwali session or one of the two short test sessions of 2024. It never counts, on any weekday.

- [x] **Step 2: Write the failing test**

```python
cal = Calendar.load()
def test_sessions_per_year(self):
    counts = {y: len(cal.between(f'{y}-01-01', f'{y}-12-31')) for y in range(2017, 2028)}
    self.assertEqual(counts, {2017: 247, 2018: 245, 2019: 244, 2020: 251, 2021: 247, 2022: 247, 2023: 245,
                              2024: 246, 2025: 248, 2026: 246, 2027: 251})
def test_nth_session(self):
    self.assertEqual([cal.after('2026-12-24', n) for n in (1, 5, 10, 20, 40, 60)],
                     ['2026-12-28', '2027-01-01', '2027-01-08', '2027-01-22', '2027-02-22', '2027-03-24'])
    self.assertEqual([cal.after('2027-01-11', n) for n in (1, 5, 10, 20, 40, 60)],
                     ['2027-01-12', '2027-01-18', '2027-01-25', '2027-02-09', '2027-03-09', '2027-04-09'])
def test_special_days(self):
    self.assertFalse(cal.is_session('2026-01-15'))        # added three days before
    self.assertTrue(cal.is_session('2026-02-01'))         # a Sunday with a full session
    self.assertFalse(cal.is_session('2026-11-08'))        # Diwali session on a Sunday
    self.assertFalse(cal.is_session('2027-10-29'))        # Diwali session on a Friday
    self.assertEqual(cal.between('2027-10-27', '2027-11-02'), ['2027-10-27', '2027-10-28', '2027-11-01', '2027-11-02'])
def test_after_the_official_list_every_weekday_counts(self):
    self.assertEqual(cal.after('2027-12-31', 1), '2028-01-03')
    self.assertEqual([cal.official_left(d) for d in ('2026-12-24', '2027-09-30', '2027-12-17', '2027-12-20')], [255, 65, 10, 9])
def test_last_ended(self):
    at = lambda s: cal.last_ended(datetime.fromisoformat(s))
    self.assertEqual(at('2026-12-24T15:59+05:30'), '2026-12-23')
    self.assertEqual(at('2026-12-24T11:30+01:00'), '2026-12-24')    # 16:00 in India
    self.assertEqual(at('2026-12-27T12:00+05:30'), '2026-12-24')
def test_a_late_holiday(self):
    self.assertEqual(cal.without(['2027-01-12']).after('2027-01-11', 1), '2027-01-13')
```

  `test_calendar_horizon.py` is the only test that reads the real clock, because the spec asks for it: `official_left(today)` must be at least 10. Its message is "Add next year's NSE holidays to engine/data/holidays.json. The circular is normally published in December."
- [x] **Step 3: Run** `npm run test:engine`. Expected: FAIL, `No module named 'swing.calendar'`.
- [x] **Step 4: Implement.** `last_ended` refuses a time without a time zone with `ValueError`. `load` raises `ValueError` for a date listed twice or in two lists.
- [x] **Step 5: Run again.** Expected: PASS.
- [x] **Step 6: Commit** `feat(phase-2): add the NSE calendar for 2017 to 2027`

---

### Task 2.4: Read prices, splits and both NSE formats

**Files:**
- Modify: `engine/swing/prices.py`, `engine/tests/test_prices.py`, `engine/tests/test_http.py`
- Create: `engine/tests/fixtures/nse_day_old.csv`

**Interfaces:**
- Consumes: `http.get`, `SourceError`, `chart_url`, `parse_chart`, `nse_url`, `parse_nse` from Task 1.6. Their signatures stay.
- Produces:

```python
INDEX = '^NSEI'; RATE = 'SEKINR=X'                 # chart_url adds .NS only to stocks
class Quotes(NamedTuple):
    bars: list[Bar]; splits: list[tuple[str, float]]; dividends: list[tuple[str, float]]
def parse_quotes(body: bytes) -> Quotes            # parse_chart(body) is parse_quotes(body).bars
def closes_on(bars, sessions) -> list[float]       # index or rate: the last known close for each session
class PriceError(Exception)
```

- [x] **Step 1: Write the failing tests.** Build Yahoo's answer in the test: `chart(rows, splits={}, dividends={})` with `meta.gmtoffset` 19800 and timestamps at 09:15 in India.

```python
q = parse_quotes(chart(ROWS, splits={'2026-06-04': (3, 2)}, dividends={'2026-07-16': 2.0}))
self.assertEqual(q.splits, [('2026-06-04', 1.5)])               # numerator / denominator, new shares for one old
self.assertEqual(q.dividends, [('2026-07-16', 2.0)])
self.assertEqual(parse_quotes(chart([('2026-01-05', 100.123456, 101, 99, 100, 10)])).bars[0].open, 100.1235)
self.assertEqual(nse_url('2024-07-05'), 'https://nsearchives.nseindia.com/content/historical/EQUITIES/2024/JUL/cm05JUL2024bhav.csv.zip')
self.assertTrue(nse_url('2024-07-08').endswith('/content/cm/BhavCopy_NSE_CM_0_0_0_20240708_F_0000.csv.zip'))
self.assertEqual(parse_nse(zipped('nse_day_old.csv')), {'ALFA': Bar('2023-11-03', 382, 387.9, 344.3, 350.9, 1402598)})
self.assertEqual(closes_on([Bar('2026-01-30', 1, 1, 1, 7.5, 0)], ['2026-01-29', '2026-01-30', '2026-02-01']), [7.5, 7.5, 7.5])
```

  Also: a bar with a missing value, a price of 0 or below, or a high below its low is left out. Yahoo's error answer, an empty result and an HTML page raise `PriceError`. In `test_http.py`: 30 requests make 29 pauses of 0.5 s, and a 404 raises `SourceError` with `status` 404 after one request.
- [x] **Step 2: Write `nse_day_old.csv`:** the header `SYMBOL,SERIES,OPEN,HIGH,LOW,CLOSE,LAST,PREVCLOSE,TOTTRDQTY,TOTTRDVAL,TIMESTAMP,TOTALTRADES,ISIN,` with the row `ALFA` / `EQ` above (`TIMESTAMP` is `03-NOV-2023`) and one `BETA` / `BE` row that must be ignored.
- [x] **Step 3: Run** `npm run test:engine`. Expected: FAIL, `cannot import name 'parse_quotes'`.
- [x] **Step 4: Implement.** `nse_url` uses the old name up to 5 Jul 2024 and the new one after. `parse_nse` tells the formats apart by the header. New columns: `TradDt`, `TckrSymb`, `SctySrs`, `OpnPric`, `HghPric`, `LwPric`, `ClsPric`, `TtlTradgVol`. Month names come from a fixed table. Round prices to 4 decimals. A date in `closes_on` before the first bar takes the first close.
- [x] **Step 5: Run again.** Expected: PASS.
- [x] **Step 6: Commit** `feat(phase-2): read splits, dividends and older NSE files`

---

### Task 2.5: Missing, false and different prices

**Files:**
- Modify: `engine/swing/prices.py`, `engine/tests/test_prices.py`

**Interfaces:**
- Produces:

```python
def real_bars(bars, calendar) -> list[Bar]                      # drops volume 0 and every day that is not a session
def thin_sessions(by_symbol: Mapping[str, Sequence[Bar]], sessions) -> list[str]
def fill_from_nse(bars, day: str, nse: Bar | None, splits) -> list[Bar]
def agrees(yahoo: Bar, nse: Bar) -> bool                        # closes at most 0.5% apart
def on_sessions(bars, sessions) -> list[Bar | None]             # what follow needs
```

- [x] **Step 1: Write the failing tests**

| Case | Expected |
| --- | --- |
| Bar of `2026-01-15`, one price, volume 0 | dropped |
| Bar of `2026-11-08` (Diwali session) with volume | dropped |
| Bar with volume 0 and four different prices | dropped |
| Bar with one price and volume 300 | kept: it is locked, not missing |
| `thin_sessions` with 10 stocks: one lacks `2026-01-05`, all lack `2026-01-06` | `['2026-01-05', '2026-01-06']`: 10% or more is thin |
| The same with 11 stocks | `['2026-01-06']` |
| A stock whose first bar is later than the session | not counted as lacking it |
| `fill_from_nse` for `2026-02-01`, NSE bar 3785.5 / 3804.9 / 3695 / 3729 / 610655, splits `[('2025-05-02', 2), ('2026-06-04', 1.5)]` | close 2486.0, open 2523.6667, volume 915982: only later splits count |
| The day already has a bar, or `nse` is `None` | unchanged |
| `agrees`: closes 100.5 and 100, then 100.51 and 100 | `True`, `False` |
| `on_sessions` with bars on the 5th and 7th, sessions 5th to 7th | `[bar, None, bar]` |

- [x] **Step 2: Run** `npm run test:engine`. Expected: FAIL.
- [x] **Step 3: Implement.** Volume is multiplied by the ratio and rounded down. The result of `fill_from_nse` is sorted by date. `real_bars` is only for stocks: the index has real days with volume 0.
- [x] **Step 4: Run again.** Expected: PASS.
- [x] **Step 5: Commit** `feat(phase-2): repair missing and false prices`

---

### Task 2.6: The break list

**Files:**
- Create: `engine/data/breaks.json`
- Modify: `engine/swing/prices.py`
- Test: `engine/tests/test_breaks.py`

**Interfaces:**
- Produces:

```python
BREAK = 0.20
def load_breaks(path: Path = BREAKS) -> dict[str, list[tuple[str, str]]]     # symbol -> (date, 'real' | 'cut')
def open_gaps(bars) -> list[str]                                             # days that open more than 20% from the previous close
def price_breaks(symbol, bars, breaks) -> list[tuple[str, str | None]]       # open_gaps with their kind, None = not classified
def after_cut(symbol, bars, breaks) -> list[Bar]                             # from the day of the last cut
```

- [x] **Step 1: Write `breaks.json`** as `{ symbol, date, kind, why, source }[]`, sorted by symbol and date. These 31 were classified by comparing Yahoo with the NSE's own file of that day. `source` is the `nse_url` of the day, plus the notice of step 2.

| Kind | Symbol and date | Yahoo's gap | NSE's gap | Why |
| --- | --- | --- | --- | --- |
| `cut` | TRENT 2026-01-01, CONCOR 2025-01-01, CGCL, GPIL and MOTILALOFS 2024-01-01 | −33, −20, −75, −80, −75% | none (CONCOR −0.1%) | Yahoo corrected a later split or bonus only from 1 January |
| `cut` | CDSL 2017-07-03 | −50% | +0.2% | The first day of trading was not corrected |
| `cut` | VEDL 2026-04-30, TMPV 2025-10-14, STLTECH 2025-04-24, SCI 2023-03-31, ABREL 2019-10-11 | −63, −39, −30, −22, −56% | the same (TMPV is `TATAMOTORS` in that file) | Demerger |
| `cut` | HEGAM 2026-09-07 | −64% | not found under this symbol | Demerger with a new symbol |
| `cut` | MOTHERSON 2022-01-14, ANANTRAJ 2020-10-06 | +35, +27% | −17, −47% | Demerger that Yahoo corrected wrongly |
| `cut` | ASTERDM 2024-04-23 | −23% | −23% | Special dividend of ₹118 |
| `cut` | PATANJALI 2020-01-27 | −95% | previous close 3.35, open 16.20 | New shares after insolvency |
| `real` | AIAENG and VBL 2020-03-23, COHANCE 2020-03-24, KFINTECH 2025-04-07, PIRAMALFIN 2026-09-24 | −20% | −20% | Opened at the daily limit |
| `real` | KPRMILL 2020-08-31 and 2026-02-03 | +20% | +20% | Opened at the daily limit |
| `real` | CGPOWER and NEULANDLAB 2019-02-14, IFCI and IRCON 2024-01-23 | −35, +25, +29, +21% | under 8% | Yahoo has no prices for the session before |
| `real` | IRFC 2024-01-16, FORCEMOT 2024-02-14, PNBHOUSING 2021-11-12 | +22, +31, −20% | under 7% | False bars before it |
| `real` | FINCABLES 2026-11-09 | +21% | +1.1% | The price moved in the Diwali session, which does not count |

  Compare gaps with a tolerance of 1e-9, so a stock that opens exactly at its 20% limit is not a break. Some `real` rows are such cases, and it does no harm that they are listed.

  The spec counts 35. The other four are INDIAMART around the Diwali sessions of 2019 and 2020. They disappear with `real_bars`, so they are not in the file.
- [x] **Step 2: Confirm the company actions.** Done on 2026-12-27 from web searches: no notice contradicted a reason. VEDL, TMPV and HEGAM have news reports only, marked "notice not found". For each `cut` with the reason demerger, insolvency or special dividend, find the NSE or company notice and put its address in `source`. The kinds come from prices, but these reasons come from general knowledge. If a notice contradicts a reason, correct `why`. If it shows that nothing was split off or paid, make it `real` and add a row to `docs/DECISIONS.md`. If you cannot find a notice, write `"source": "<nse_url>, notice not found"`.
- [x] **Step 3: Write the failing test**

```python
def test_the_file(self):
    kinds = Counter(kind for rows in load_breaks().values() for _, kind in rows)
    self.assertEqual(kinds, {'cut': 16, 'real': 15})
def test_gaps(self):
    b = lambda d, o, c: Bar(d, o, max(o, c), min(o, c), c, 10)
    bars = [b('d1', 100, 100), b('d2', 80, 100), b('d3', 79.9, 80), b('d4', 96.1, 96)]
    self.assertEqual(open_gaps(bars), ['d3', 'd4'])                      # exactly 20% is not a break
    known = {'ALFA': [('d3', 'cut')]}
    self.assertEqual(price_breaks('ALFA', bars, known), [('d3', 'cut'), ('d4', None)])
    self.assertEqual([x.date for x in after_cut('ALFA', bars, known)], ['d3', 'd4'])
    self.assertEqual(after_cut('BETA', bars, known), bars)
```

  If step 2 changed a kind, change the counts here too.
- [x] **Step 4: Run** `npm run test:engine` (FAIL), **implement**, and run again. Expected: PASS. `load_breaks` refuses an unknown kind and a row that is there twice.
- [x] **Step 5: Commit** `feat(phase-2): classify the known price breaks`

---

### Task 2.7: The list of stocks

**Files:**
- Create: `engine/swing/universe.py`, `engine/tests/fixtures/ind_nifty500list.csv` (the NSE's public list, downloaded once from `INDEX_URL`)
- Test: `engine/tests/test_universe.py`

**Interfaces:**
- Produces:

```python
INDEX_URL = 'https://www.niftyindices.com/IndexConstituent/ind_nifty500list.csv'
BANDS_URL = 'https://nsearchives.nseindia.com/content/equities/sec_list.csv'
MIN_SESSIONS = 200; KEEP_SESSIONS = 65
class Stock(NamedTuple): symbol: str; name: str; industry: str
class UniverseError(Exception)
def parse_index(body: bytes) -> list[Stock]                 # series EQ only, sorted by symbol
def parse_bands(body: bytes) -> dict[str, float | None]     # series EQ, None = no fixed limit
def old_enough(bars) -> bool                                # 200 sessions with a price
def still_kept(left_on: str, day: str, calendar) -> bool    # at most 65 sessions after it left
```

- [x] **Step 1: Write the failing tests**

| Input | Expected |
| --- | --- |
| The recorded list | as many stocks as it has `EQ` rows. On 26 Dec 2026 that was 496 of 500, with 20 industries in all 500 |
| `Company Name,Industry,Symbol,Series,ISIN Code` with `ALFA` in `EQ` and `BETA` in `BE` | only `ALFA` |
| Fewer than 400 `EQ` rows, an HTML page, or another header | `UniverseError`, so a broken download never empties the list. The minimum is the parameter `at_least=400`; the small tests pass 1. |
| Bands `20`, `5`, `No Band`, and a `BE` row | 20.0, 5.0, `None`, ignored |
| 199 bars, 200 bars | `False`, `True` |
| Left on `2026-12-24`, asked on `2027-04-01` and `2027-04-02` | `True` (the 65th session), `False` |

- [x] **Step 2: Run** (FAIL), **implement** with `csv`, never by splitting on commas, and run again. Expected: PASS.
- [x] **Step 3: Commit** `feat(phase-2): read the Nifty 500 and the daily limits`

The nightly run reads this list every evening, with one request. That is simpler than a monthly refresh and keeps the same promise. Add this to `docs/DECISIONS.md` in the same commit.

---

### Task 2.8: Setups and inputs

**Files:**
- Create: `engine/swing/setups.py`
- Test: `engine/tests/test_setups.py`

**Interfaces:**
- Consumes: `atr14`.
- Produces: `SETUPS`, `INPUTS`, `new_setups` and `inputs` as in the master plan, and `rsi(closes, n=14)`, `find_setups(closes)` copied from `trader-scanner/scan.py` at `3d0f4ef`.

**Definitions.** `C` is the last close. Averages include the last bar unless stated otherwise.

| Input | Definition |
| --- | --- |
| Setups | `find_setups` on the last **64** closes. RSI depends on where it starts, so the window is fixed. A setup is new when it is not in `find_setups` of the 64 closes that end one bar earlier. Order as in `SETUPS`. Fewer than 65 closes: none. |
| The five flags | 1.0 when the setup is new, else 0.0 |
| `rsi14` | `rsi` of the last 64 closes, 0 to 100 |
| `ret20`, `ret120` | `C ÷ close 20 (120) bars earlier − 1` |
| `dist50_atr`, `dist200_atr` | `(C − mean of the last 50 (200) closes) ÷ atr14` |
| `atr_pct` | `atr14 ÷ C` |
| `vol_ratio20` | last volume ÷ mean volume of the 20 bars **before** it, at most 10 |
| `nifty_above200` | 1.0 when the index is at or above the mean of its last 200 closes, else 0.0 |
| `nifty_ret20` | as `ret20`, for the index |

Fewer than 200 bars or 200 index closes, or an ATR of 0, raises `ValueError`. Bars are the sessions with a price, so a missing day is skipped, not counted.

- [x] **Step 1: Write the failing test**

```python
base = [100.0, 101.0] * 40
CASES = [([103.0], ['breakout_20d']), ([103.0, 104.0], []), ([98.0, 96.0, 94.0, 92.0], ['oversold']),
         ([100.0 - 2 * i for i in range(1, 13)] + [80.0], ['oversold_bounce']),
         ([100 + 1.5 * i for i in range(1, 11)] + [115.0, 115.5], ['breakout_20d', 'bull_flag']),
         ([99.0, 98.0, 97.0, 97.0, 98.0, 99.0, 102.0], ['breakout_20d', 'reclaim_ma20'])]
def test_each_setup(self):
    for tail, expected in CASES:
        self.assertEqual(new_setups(base + tail), expected)
    self.assertEqual(new_setups(base[:64]), [])
def test_same_as_the_skill(self):                  # counted with the skill's own scan.py
    found = Counter()
    for seed in range(10):
        r, c = random.Random(seed), [100.0]
        for _ in range(299): c.append(round(c[-1] * (1 + (r.random() - 0.5) * 0.08), 2))
        for i in range(64, 300): found.update(new_setups(c[:i + 1]))
    self.assertEqual(found, {'breakout_20d': 146, 'bull_flag': 71, 'oversold': 36, 'oversold_bounce': 46, 'reclaim_ma20': 153})
def test_inputs(self):
    r, p, bars = random.Random(42), 500.0, []
    for _ in range(260):
        o = round(p * (1 + (r.random() - .5) * .01), 2); c = round(o * (1 + (r.random() - .48) * .03), 2)
        h = round(max(o, c) * (1 + r.random() * .01), 2); l = round(min(o, c) * (1 - r.random() * .01), 2)
        bars.append(Bar('d', o, h, l, c, int(100000 * (1 + r.random())))); p = c
    index = [round(20000 + 10 * i + 300 * math.sin(i / 15), 2) for i in range(260)]
    expected = {**dict.fromkeys(SETUPS, 0.0), 'rsi14': 49.036965, 'ret20': -0.008601, 'ret120': 0.085451, 'dist50_atr': -0.0686,
                'dist200_atr': 1.35261, 'atr_pct': 0.018129, 'vol_ratio20': 1.195595, 'nifty_above200': 1.0, 'nifty_ret20': -0.001476}
    got = inputs(bars, index)
    self.assertEqual(tuple(got), INPUTS)
    for name, value in expected.items(): self.assertAlmostEqual(got[name], value, 6)
```

- [x] **Step 2: Run** `npm run test:engine`. Expected: FAIL, `No module named 'swing.setups'`.
- [x] **Step 3: Implement.** Copy the two functions unchanged, with the header "From day-trader-skill, trader-scanner/scan.py, commit 3d0f4ef, MIT. See engine/THIRD_PARTY.md." `find_setups` returns a pair there. Keep that, and use only the tags.
- [x] **Step 4: Run again.** Expected: PASS.
- [x] **Step 5: Commit** `feat(phase-2): find setups and the inputs for the model`

---

### Task 2.9: Check it with real prices

**Files:**
- Create: `engine/research/__init__.py`, `engine/research/check_prices.py`
- Modify: `package.json` (`"check:prices": "PYTHONPATH=engine python3 -m research.check_prices"`), the file map and the command table of the master plan

**Interfaces:**
- Consumes: every module of this phase. Standard library only.
- Produces: a check to run by hand. It saves the 10-year charts of `TCS`, `TRENT`, `VEDL` and `TMPV` and the NSE file of 1 Feb 2026 in `.research/check/`, and reads them from there the next time. It is not part of `verify`, because it needs the network.

- [x] **Step 1: Write the script.** It prints one line for each check and exits with 1 if any fails:

```text
PASS  15 Jan 2026 is in Yahoo's answer for TCS and not in the cleaned bars
PASS  1 Feb 2026 is missing at Yahoo and filled from the NSE file: TCS 3186.90, TRENT 2486.00
PASS  no bar of VEDL before 2026-04-30, TMPV before 2025-10-14, TRENT before 2026-01-01
PASS  no test trade crosses a break: the first signal is on or after the cut, for all three
PASS  TCS: new_setups equals ../day-trader-skill on every day
PASS  TCS: Yahoo and the NSE agree on 1 Feb 2026 after filling, and every gap over 20% is in breaks.json
```

  For the setups, load `../day-trader-skill/trader-scanner/scan.py` with `importlib` and set `sys.dont_write_bytecode = True` first, so nothing is written there. TRENT's 1 Feb close is the NSE's 3,729.00 divided by 1.5, the split of 4 Jun 2026. A later split would change both figures: then check by hand and correct the line.
- [x] **Step 2: Run** `npm run check:prices`. Done on 2026-12-27: six PASS lines. VEDL has only 163 sessions since its cut, so line 4 has no signal to check for it yet. The file map and command table already listed the check. Expected: six lines with `PASS`, exit 0. Run `git status --short`. Expected: nothing from `.research/`, and `git -C ../day-trader-skill status --short` is the same as before.
- [x] **Step 3: Commit** `feat(phase-2): check the engine with real prices`

---

### Task 2.10: [HUMAN] Ask your broker

Nothing in the code waits for this. The chances hold for every account, because the rule waits until session 3. The answers decide which costs you type in Phase 5, and whether the app's exit advice can be followed at your broker.

- [x] ~~The agent asks Kul to send these questions to the broker:~~ Dropped by Kul, `docs/DECISIONS.md` row 8.
  1. Which account type do I have: resident, NRE or NRO, PIS or non-PIS?
  2. If I buy a share for delivery on Monday, on which day may I sell it first?
  3. Can I place a standing sell order with a stop and a target (GTT OCO) on shares I bought the day before, and does it work before they are delivered?
  4. Is DDPI active, so a sale needs no extra approval on the day?
  5. What do you charge for one delivery purchase and one sale: commission in % or fixed, lowest and highest, GST, DP charge, currency exchange, custody per year?
- [x] Dropped with the questions. ~~The agent writes only two answers in `docs/DECISIONS.md`: the first day a bought share may be sold, and whether standing sell orders work. The account type and the charges stay with Kul, because the file is public. If the answer to question 2 is later than session 3, stop: the rule would then promise exits that Kul cannot make.~~

---

## Phase 2 is done when

- [x] All rule tests pass, including gaps, stop and target on one day, a split, a missing session, and a limit filled during the day: `npm run test:engine`, 29 cases in `fixtures/rule/cases.json`.
- [x] With real prices, 15 Jan 2026 is dropped, 1 Feb 2026 is filled from the NSE file, and no trade crosses the `VEDL`, `TMPV` or `TRENT` break: `npm run check:prices` lines 1 to 4.
- [x] Setups match the skill's own output on the same prices: `test_same_as_the_skill`, and `npm run check:prices` line 5.
- [x] Every known price break has a kind, a reason and a source: `python3 -c "import json; b=json.load(open('engine/data/breaks.json')); print(len(b), all(x['why'] and x['source'] for x in b))"` prints `31 True`.
- [x] The engine needs only the standard library: `python3 -m venv /tmp/par-clean && PYTHONPATH=engine /tmp/par-clean/bin/python -m unittest discover -s engine/tests -t engine` passes.
- [x] No real price is in the repository: `git ls-files | grep -c '^\.research'` prints `0`.
- [x] `npm run verify` passes, and the 25-stock job of Phase 1 still works: `rm -rf .data && npm run scan`.
- [x] Kul has the broker's answers, or `docs/PROGRESS.md` lists them as open.
- [x] Update `docs/PROGRESS.md`, commit `docs(phase-2): record progress`, and stop for Kul's go-ahead.
