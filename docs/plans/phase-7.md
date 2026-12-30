# Phase 7: Company facts, rating, headlines and result dates

**Goal:** Kul opens a stock and reads what the company earns, owes and is worth, with the period beside every figure, four grades and an overall grade, recent headlines, and the announced result dates of everything Kul owns.

**Read first:** the master plan, and in the spec "Company facts and rating", "Portfolio", "Data", "Good manners and failures" and "Data files (contract)".

**Before you start:** Tasks 7.1 to 7.6 (engine) need Phase 4 and may run beside Phase 5. Tasks 7.7 to 7.10 (app) need Phases 5 and 6.

**Rules for the whole phase**

- Company figures never change a chance, a rank or a plan.
- A figure that cannot be trusted becomes `{ "missing": ... }`. Never fill it with a guess.
- Fixtures use invented symbols, some with real numbers from Yahoo on 26 Dec 2026.
- All amounts in `companies` are plain rupees. Only the app turns them into crore.

---

### Task 7.1: Sort the financial companies

**Files:**
- Create: `engine/data/financials.csv`, `engine/tests/test_financials.py`
- Create, if Phase 2 did not: `engine/tests/fixtures/ind_nifty500list.csv`, the recorded NSE list

**Interfaces:**
- Produces: a CSV with the columns `symbol,kind`, where `kind` is `lender`, `insurer` or `other`. One row for each company whose industry is `Financial Services`, sorted by symbol.

- [x] **Step 1: Write the failing test.** Every `EQ` company with industry `Financial Services` in the recorded list is in the CSV exactly once, nothing else is in it, and every `kind` is one of the three. The failure message names the missing symbols.
- [x] **Step 2: Run** `npm run test:engine`. Expected: FAIL, 98 symbols missing.
- [x] **Step 3: Write the CSV.** A starting point from general knowledge, not checked against filings. Task 7.2 does that.
  - `insurer` (10): CANHLIFE GICRE HDFCLIFE ICICIGI ICICILIFE LICI MFSL NIACL SBILIFE STARHEALTH
  - `other` (29): 360ONE ABSLAMC AIIL ANANDRATHI ANGELONE BAJAJFINSV BAJAJHLDNG BSE CAMS CDSL CHOICEIN CHOLAHLDNG CRISIL GROWW HDFCAMC ICICIAMC IEX JIOFIN JMFINANCIL KFINTECH MCX MOTILALOFS NAM-INDIA NUVAMA PAYTM PINELABS POLICYBZR TATAINVEST UTIAMC
  - `lender` (59): all the rest
- [x] **Step 4: Run** `npm run test:engine`. Expected: PASS.
- [x] **Step 5: Commit** `feat(phase-7): sort the financial companies`

### Task 7.2: [HUMAN] Check the list once

- [ ] Kul reads `engine/data/financials.csv`. Look hardest at the companies that are partly a lender or own one: `ABCAPITAL`, `AIIL`, `BAJAJFINSV`, `CHOLAHLDNG`, `JIOFIN`, `JMFINANCIL`, `MFSL`, `MOTILALOFS`.
- [ ] The agent makes the changes Kul asks for and writes the date of the check in `docs/DECISIONS.md`. Later tasks do not wait for this.

---

### Task 7.3: Read and choose the figures

**Files:**
- Create: `engine/swing/companies.py`, `engine/tests/test_companies.py`, `engine/tests/fixtures/fundamentals_alfa.json` (one recorded response, renamed)

**Interfaces:**
- Consumes: the paced fetch from `engine/swing/http.py`.
- Produces:

```python
class Point(NamedTuple): date: str; value: float; currency: str
Series = dict[str, list[Point]]                 # 'annualNetIncome' -> oldest first
def timeseries_url(symbol: str, now: int) -> str
def parse_series(data: bytes) -> Series
def figures(series: Series, close: float, splits: Sequence[tuple[str, float]], usd_inr: float | None,
            today: str) -> tuple[dict[str, dict], str]     # FigureKey -> Figure, and 'INR' | 'USD'
```

The address is `https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/<SYM>.NS?symbol=<SYM>.NS&type=<comma list>&period1=1262304000&period2=<now>`, with the symbol URL-encoded (`M%26M`). Ask only for types that returned data in the probe:

| Prefix | Types |
| --- | --- |
| `quarterly`, `annual`, `trailing` | `OperatingRevenue`, `NetIncome` |
| `annual`, `trailing` | `FreeCashFlow`, `OperatingCashFlow` |
| `annual` | `GrossProfit`, `OperatingIncome` |
| `quarterly`, `annual` | `TotalDebt`, `StockholdersEquity`, `TotalAssets`, `OrdinarySharesNumber` |

`TotalRevenue`, EPS, market value and PE types return nothing. The answer is `timeseries.result[]`. Each item has its key in `meta.type[0]` and a list under that key, which may contain `null`.

**How each figure is chosen**

| Figure | Rule |
| --- | --- |
| `netIncome`, `freeCashFlow` | The newer of trailing and annual by end date. On the same date, annual. |
| `revenue` | The same, but trailing only if four quarters end on its date, within 370 days, and their sum is within 2%. Otherwise annual. |
| `eps` | `netIncome` ÷ `shares`, with the period of `netIncome` |
| Margins, `returnOnEquity`, `returnOnAssets` | Last financial year only: income ÷ revenue, equity or assets of that same year |
| Growth, 1 and 3 years | `annual` points 1 and 3 years apart (± 15 days). Three years is per year: `(last ÷ first)^(1/3) − 1`. |
| `debt`, `equity`, `shares` | The newest of quarterly and annual. `period: 'date'`. |
| `debtToEquity`, `equityToAssets` | Newest date on which both exist |
| `cashFlowToDebt` | Operating cash flow, chosen like `netIncome`, ÷ `debt` |
| `marketValue`, `priceTo…` | `shares` × close, against the figures above, all in rupees |

A figure whose end date is more than 15 months before `today` is `notAvailable`.

- [x] **Step 1: Write the failing tests.** `today` is `2026-12-26`. Compare ratios to 4 decimals.

| Case | Input | Expected |
| --- | --- | --- |
| Revenue does not match its quarters | trailing 971.54 bn to 30 Sep 2026; quarters 249.15, 206.07, 207.87, 203.37 bn; annual 873.05 bn to 31 Mar 2026 | 873.05 bn, `2026-03-31`, `year`, because the sum is 866.46 bn |
| Net income is still the newer one | trailing 70.32 bn to 30 Sep 2026; 887,312,335 shares | `fourQuarters`, `eps` 79.25 |
| Margins and return | year: operating income 75.54, net income 50.73, revenue 873.05, equity 157.03 bn | `operatingMargin` 0.0865, `returnOnEquity` 0.3231 |
| Growth | annual net income 32.50, 34.96, 33.37, 50.73 bn | 1 year 0.5202, 3 years 0.1600 |
| Same end date twice, or only two quarters to check revenue against | trailing and annual both to 31 Mar 2026 | annual, `year` |
| Dollar reporter | trailing net income 3,303 m, revenue 20,367 m, quarters 5,099, 5,040, 5,082, 5,145 m USD, `usd_inr` 92.849 | 306,680,247,000 and 1,891,055,583,000 rupees, both `fourQuarters`, reported in `USD` |
| Dollar growth and margin | annual revenue 18,212 … 19,277, 20,158; operating income 4,089 m | 0.0457, 0.0344 and 0.2028: the rate plays no part |
| Split after the report | 29,496,100 shares on 30 Sep 2026, split 5 on 23 Dec 2026 | 147,480,500 shares |
| Split before the report | the same count, split on 1 Sep 2026 | 29,496,100 shares |
| Loss | net income −5 bn | value kept, `priceToEarnings` is `{ "missing": "noProfit" }` |
| Negative equity | equity −2 bn | `debtToEquity`, `returnOnEquity` and `priceToBook` are `negativeEquity` |
| Negative free cash flow | −100.82 bn | value kept, `priceToFreeCashFlow` is `notAvailable` |
| Growth from a loss | first year −1 bn | `notAvailable` |
| Three-year growth into a loss | last year −1 bn | `noProfit` |
| No debt | debt 0 | `debtToEquity` 0, `cashFlowToDebt` `notAvailable` |
| Too old | newest end date `2025-09-25` | `notAvailable`. With `2025-09-26` it is kept. |
| `null` in a list, or a type missing | recorded fixture | skipped, every `FigureKey` is present in the result |

- [x] **Step 2: Run** `npm run test:engine`. Expected: FAIL, `No module named 'swing.companies'`.
- [x] **Step 3: Implement.** Apply only splits dated after the date of the share count. Checked on 26 Dec 2026: Yahoo still gave the old count for the four stocks that had split since their last report (`TECHM`, `BOSCHLTD`, `CHOICEIN`, `CONCORDBIO`), but corrects older counts itself once a newer report arrives.
- [x] **Step 4: Run** `npm run test:engine`. Expected: PASS.
- [x] **Step 5: Commit** `feat(phase-7): read company figures`

---

### Task 7.4: Grades

**Files:**
- Create: `engine/swing/rating.py`, `engine/tests/test_rating.py`

**Interfaces:**
- Consumes: rows with `symbol`, `group`, `kind`, `figures`.
- Produces:

```python
def group_of(symbol: str, industry: str, financials: dict[str, str]) -> tuple[str, str] | None   # group, contract kind
def merge_small(rows: list[dict]) -> list[dict]                  # a financial subgroup under 15 joins all financial companies
def ranks(values: dict[str, float], higher_is_better: bool) -> dict[str, float]     # 0 to 100, best is 100
def fifths(scores: dict[str, float]) -> dict[str, str]           # 'A' to 'E'
def rate(rows: list[dict]) -> dict[str, dict[str, str]]          # symbol -> grades, missing grades left out
```

**Groups.** "Construction and property", "Consumer goods" and "Services, telecom and media" join industries as in the spec. Financial companies become "Lenders", "Insurers" or "Other financial companies". `other` has the contract kind `company` and is graded like most companies. Insurers are only 10, so their group is "Financial companies" and their figures are ranked among all 98. `group_of` returns `None` for a financial company missing from the CSV.

**Ranks.** 100 × (companies that are worse + half of the others that are equal) ÷ (companies − 1).
**Fifths.** Grade number = 5 × (companies strictly better) ÷ companies, rounded down: 0 is A, 4 is E. Equal scores share the better grade. With fewer than 5 scores in a group nobody gets that grade.
**Overall.** A counts 4 and E counts 0. Average the grades, then take fifths again.

- [x] **Step 1: Write the failing tests**
  1. `ranks` of price to earnings 10, 20, 20, 30, 40, lower is better: 100, 62.5, 62.5, 25, 0.
  2. `fifths` of 90, 80, 80, 70, 60, 50, 40, 30, 20, 10, 5, 4, 3, 2, 1: `AAABBBCCCDDDEEE`.
  3. Four scores in a group: no grades.
  4. A loss ranks last on price to earnings (0), also behind a company at 400. A negative free cash flow does the same on price to free cash flow.
  5. Negative equity ranks last on debt to equity, and is left out of return on equity and price to book.
  6. A company without debt gets 100 for cash flow against debt.
  7. One of the three price figures present: no `price` grade. Two: a grade.
  8. A lender gets `health` from equity against assets alone. An insurer never gets `health`, but can get `overall` from the other three.
  9. Two grades: no `overall`. Three: `overall`.
  10. 14 lenders are compared with all financial companies, 15 with each other.
  11. A financial company missing from the CSV gets `{}`.
- [x] **Step 2: Run** `npm run test:engine`. Expected: FAIL, `No module named 'swing.rating'`.
- [x] **Step 3: Implement,** then run again. Expected: PASS.
- [x] **Step 4: Commit** `feat(phase-7): grade companies within their group`

---

### Task 7.5: The weekly run

**Files:**
- Modify: `engine/swing/companies.py`, `.github/workflows/nightly.yml`, `package.json` (`"companies"`), and `scripts/publish-local.sh` if Task 1.9 created it
- Test: `engine/tests/test_companies.py`

**Interfaces:**
- Consumes: `.data-raw/latest.json` (symbol, industry, close), `.data-raw/prices.json` (splits), `rate`, `group_of`, the rate `INR=X` read like `SEKINR=X` in `prices.py`.
- Produces: `.data-raw/companies.json`, and

```python
def due(as_of: str | None, signal_date: str) -> bool
def main(argv: Sequence[str]) -> int            # --raw <folder> [--force] [--show SYMBOL ...]
```

- [x] **Step 1: Write the failing tests**
  1. `due`: no file → true. A Friday → true, unless the file is from that day. Another weekday → only when the file is 8 days old or more, which covers a Friday holiday.
  2. Not due: exit 0, the file is unchanged, and no request was made.
  3. One company fails: it keeps its row from the previous file, the rest are new.
  4. More than 30% fail: exit 1 and the previous file is unchanged.
  5. `INR=X` fails: dollar reporters keep their previous row.
  6. The log line holds counts only: `companies 2027-01-15: 489 read, 7 kept, 1 not in financials.csv`. No symbol and no figure.
- [x] **Step 2: Run** `npm run test:engine`. Expected: FAIL.
- [x] **Step 3: Implement.** Requests go through `http.get`, which waits 0.5 s and retries once. Write to a temporary name, then rename. `--show` prints the figures of the named companies in crore with their periods and writes nothing.
- [x] **Step 4: Add the step to `nightly.yml`,** between the scan and `check:data`. `due` decides whether it does anything, so the second run of a Friday also retries a failed first one:

```yaml
      - name: Company figures (Fridays)
        continue-on-error: true
        run: PYTHONPATH=engine python3 -m swing.companies --raw .data-raw
```

  `continue-on-error` is deliberate: a missing weekly file must never stop the nightly list. Raise the job's `timeout-minutes` to 45. Every weekly file stays in the history of the `data` branch, so do not squash or force-push that branch.
- [x] **Step 5: Check for real, on the Mac:** `PYTHONPATH=engine python3 -m swing.companies --raw .data-raw --force && npm run check:data -- .data-raw`. Expected: about 490 rows, exit 0, and the contract accepts the file.
  Checked on GitHub instead, on 2026-12-30: with no companies file yet, the run was due. It logged "488 read, 0 kept, 0 not in financials.csv", exited 0, and `check:data` passed all 4 files.
- [x] **Step 6: Commit** `feat(phase-7): refresh company figures every Friday`

---

### Task 7.6: Headlines

**Files:**
- Create: `engine/swing/news.py`, `engine/tests/test_news.py`, `engine/tests/fixtures/news_alfa.xml`, `news_empty.xml`
- Modify: `engine/swing/scan.py`, `engine/THIRD_PARTY.md`

**Interfaces:**
- Consumes: `parse_time` and `parse_rss`, copied from `trader-news/news.py` in the day-trader-skill repository, commit `3d0f4ef`, MIT. Name the source and commit at the top of the file and credit it in `THIRD_PARTY.md`.
- Produces: `headlines(data: bytes, symbol: str, now: datetime) -> list[dict]`, items as in the contract: `title`, `url`, `source`, `publishedAt`.

The address is `https://feeds.finance.yahoo.com/rss/2.0/headline?s=<SYM>.NS&region=IN&lang=en-IN`.

- [x] **Step 1: Write the failing tests**
  1. Newest first, at most 5, none older than 14 days, none without a date.
  2. The same title twice is kept once.
  3. A link that is not `https://` is dropped. This text comes from outside.
  4. `source` is the host of the link without `www.`.
  5. The empty feed gives `[]`, and the row in `latest` then has no `news`.
  6. In `scan.py`: news fails for one stock, or for all: the list is still published with the same plans. After 20 failures in a row the scan stops asking.
- [x] **Step 2: Run** `npm run test:engine`. Expected: FAIL.
- [x] **Step 3: Implement.** Headlines are fetched last in the scan, 0.5 s apart, after every plan is ready.
- [x] **Step 4: Run** `npm run test:engine`. Expected: PASS.
- [x] **Step 5: Commit** `feat(phase-7): add headlines`

---

### Task 7.7: Example data and the words for a figure

**Files:**
- Create: `src/domain/companyView.ts`, `src/domain/companyView.test.ts`
- Modify: `src/domain/format.ts`, `scripts/make-example.ts`, `fixtures/contract/companies.json` (written by the script), the file map in the master plan

**Interfaces:**
- Produces:

```ts
export function formatCrore(rupees: number): string                 // 873_050_000_000 -> '₹87,305 crore'
export interface FigureLine { key: FigureKey; label: string; value: string; period: string | null }
export interface FigureGroup { title: 'Size' | 'Results' | 'Growth' | 'Margins' | 'Health' | 'Valuation'; lines: FigureLine[] }
export function companyGroups(row: CompanyRow): FigureGroup[]
export function upcomingResults(rows: LatestRow[], symbols: readonly string[], today: string): { symbol: string; name: string; resultsOn: string }[]
```

- [x] **Step 1: Write the failing tests.** Periods read "Four quarters to 30 Sep 2026", "Year to 31 Mar 2026" and "On 30 Sep 2026". Missing figures read "Not available", "No profit" and "Negative equity", with `period` null. 0.0865 reads "8.7%", 2.1856 as a ratio "2.19". `upcomingResults` sorts by date, drops past dates and symbols not asked for, and names each symbol once. Every `FigureKey` is in exactly one group, with return on equity and on assets under Margins.
- [x] **Step 2: Run** `npx vitest run src/domain/companyView.test.ts`. Expected: FAIL.
- [x] **Step 3: Implement,** and add to the example: `ALFA` complete, with revenue 873,050,000,000 for the year to `2026-03-31`, five grades with `price` B, and two headlines, `BETA` with a loss, `GAMMA` with negative equity, `DELTA` a lender, `EPSILON` an insurer without `health`, `ZETA` reporting in USD, `ETA` with only market value and no grades. `THETA` has no row.
- [x] **Step 4: Run** `npm run make-example && npm run check:data -- fixtures/contract && npx vitest run`. Expected: PASS.
- [x] **Step 5: Commit** `feat(phase-7): describe company figures in words`

### Task 7.8: Company tab

**Files:**
- Create: `src/features/stock/CompanyTab.tsx`, `FigureTable.tsx`, `GradeList.tsx`, `e2e/company.spec.ts`
- Modify: `src/features/stock/StockScreen.tsx`, `e2e/a11y.spec.ts`

**Interfaces:**
- Consumes: `companyGroups`, the data client's `companies`.
- Produces: `<CompanyTab symbol={string} />`, `<FigureTable group={FigureGroup} />`, `<GradeList grades={CompanyRow['grades']} group={string} />`.

- [x] **Step 1: Write the failing e2e spec**
  1. `/stock/ALFA`, tab Company: six headings, "₹87,305 crore" with "Year to 31 Mar 2026", and "Figures from" with the date of the file.
  2. Grades are words and letters, not only colour: "Price: B", and "Compared with" and the group name.
  3. "This describes the company. It does not predict the next few weeks." is visible whenever a grade is. Also check that no grade appears on Today, Plan or What-if.
  4. `BETA` shows "No profit". `GAMMA` shows "Negative equity" three times. `EPSILON` shows "Health: Not enough data".
  5. `ZETA` shows "Reported in US dollars and converted to rupees."
  6. `ETA` shows "Not available" and "Not enough data". `THETA` shows "No company facts for this stock yet."
  7. `companies` cannot be loaded: this tab says so, and the Plan tab still works.
- [ ] **Step 2: Run** `npx playwright test e2e/company.spec.ts`. Expected: FAIL.
- [x] **Step 3: Implement.** Load `companies` only when the tab opens. One column at 390 px, two at 1280 px.
- [ ] **Step 4: Run at three projects,** with axe. Expected: PASS, 0 violations.
- [x] **Step 5: Commit** `feat(phase-7): add the company tab`

### Task 7.9: News tab

**Files:**
- Create: `src/features/stock/NewsTab.tsx`, `e2e/news.spec.ts`
- Modify: `src/features/stock/StockScreen.tsx`

**Interfaces:**
- Produces: `<NewsTab items={LatestRow['news']} />`

- [x] **Step 1: Write the failing e2e spec.** `ALFA` lists two headlines with source and day. Each link has `target="_blank"` and `rel="noopener noreferrer"`. `BETA` shows "No recent headlines". Opening the tab sends no request to another site.
- [ ] **Step 2: Run** it. Expected: FAIL. **Step 3: Implement.** Titles are shown as plain text, never as HTML. (Step 3 done; the run waits for Kul.)
- [ ] **Step 4: Run at three projects.** Expected: PASS.
- [x] **Step 5: Commit** `feat(phase-7): add the news tab`

### Task 7.10: Result dates

**Files:**
- Create: `src/features/portfolio/ResultsCalendar.tsx`, `e2e/results.spec.ts`
- Modify: `src/features/portfolio/PortfolioScreen.tsx`, `src/features/stock/CompanyTab.tsx`

**Interfaces:**
- Consumes: `upcomingResults`, `watchedSymbols`, `resultsChecked` in `latest` (Task 4.3), open trades and holdings from the repositories.
- Produces: `<ResultsCalendar items={ReturnType<typeof upcomingResults>} checked={boolean} />`

- [x] **Step 1: Write the failing e2e spec**
  1. With an open trade in `ALFA`, Portfolio lists "Alfa Industries" and "Results on Wed 13 Jan". The same when ALFA is only starred. A stock Kul neither owns nor watches is not listed.
  2. Nothing owned or watched has a date: "No date announced yet".
  3. `resultsChecked` false: "Result dates unavailable", in Portfolio and on the Company tab, and never "No date announced yet".
- [ ] **Step 2: Run** `npx playwright test e2e/results.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement,** then run at three projects with axe. Expected: PASS. (Implemented; the run waits for Kul.)
- [x] **Step 4: Commit** `feat(phase-7): add the results calendar`

---

### Task 7.11: [HUMAN] Check 15 companies

- [ ] **Step 1, agent:** run `PYTHONPATH=engine python3 -m swing.companies --raw .data-raw --show HDFCBANK INFY TITAN HDFCLIFE RELIANCE TCS ITC MARUTI SUNPHARMA NTPC BAJFINANCE SBIN DRREDDY BOSCHLTD` and add one company with a loss from the new file. Give Kul the table, with links to each company's annual report.
- [ ] **Step 2, Kul:** compare revenue, net income, equity and number of shares for the last financial year. Each should agree within 1%. `BOSCHLTD` split on 23 Dec 2026, so compare its share count after the split.
- [ ] **Step 3, agent:** write the result in `docs/PROGRESS.md`. For a difference above 1%, find out whether the report counts something else (banks often define revenue differently) or our rule is wrong. If Yahoo itself is wrong, the figure becomes "Not available" for that company.

## Phase 7 is done when

- [ ] `npm run verify` and `npm run test:e2e` pass.
- [ ] 15 companies agree with their own reports within 1%, including HDFC Bank, Infosys, Titan, one insurer and one with a loss. (Task 7.11)
- [ ] Missing figures always say so. (`npx playwright test e2e/company.spec.ts`)
- [ ] No page shows a grade without the fixed sentence. (the same spec, step 1.3)
- [ ] A Friday run published `companies`, and the run after it left the file alone. (Actions log: one line with counts, then "not due")
- [ ] **[HUMAN]** Kul opens Company, News and Portfolio on the iPhone and the Mac.
- [ ] Update `docs/PROGRESS.md`, commit `docs(phase-7): record progress`, and stop for Kul.
