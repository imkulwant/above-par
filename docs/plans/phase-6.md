# Phase 6: Trades, Portfolio and backup

**Goal:** Kul can follow a trade from the order to the exit, see what everything is worth, and move the data between devices.

**Read first:** the master plan, and in the spec "Placing the orders yourself", "The trade rule", "The exit strategy", "Position size and what-if", "Portfolio" and "Device storage".

**Before you start:** Phase 5 is done and Kul has said go. `fixtures/rule/cases.json` (Phase 2) and `fixtures/replay/cases.json` (Phase 3) exist.

**The example trade** used below: ALFA, 77 shares, signal 11 Jan 2027, entry 12 Jan, 20 sessions, last day 9 Feb, limit 1012.5, stop 950, target 1075, ATR 25, tick 0.1, bought at 1010, resident costs, `fxAtBuy` 0.1132. A quiet session is `q = [1000, 1010, 990, 1005, 1000]`.

**New names in this phase:** `src/domain/csv.ts`, `src/domain/tradeResult.ts`, `Trade.splitsApplied: string[]`, and the setting `rates`. All are already in the master plan.

---

### Task 6.1: Trades on the device

**Files:**
- Modify: `src/domain/types.ts`, `docs/plans/2026-12-26-above-par.md`
- Create: `src/data/repositories/trades.ts`
- Test: `src/data/repositories/trades.test.ts`

**Interfaces:**
- Consumes: `Trade` from the master plan, plus `splitsApplied: string[]` (dates of splits already worked into the trade).
- Produces:

```ts
export type NewTrade = Omit<Trade, 'id' | 'createdAt' | 'updatedAt'>
export const TradeSchema: z.ZodType<Trade>                     // in src/domain/types.ts, also used by the backup
export function addTrade(t: NewTrade, now?: number): Promise<Trade>
export function updateTrade(id: string, change: Partial<NewTrade>, now?: number): Promise<Trade>
export function deleteTrade(id: string): Promise<void>
export function getTrade(id: string): Promise<Trade | undefined>
export function listTrades(): Promise<Trade[]>                 // newest entry date first
```

- [x] **Step 1: Write the failing test**

```ts
test('the same plan as paper and real, and the stock bought again, are three trades', async () => {
  const paper = await addTrade({ ...alfa, kind: 'paper' })
  const real = await addTrade({ ...alfa, kind: 'real' })
  await updateTrade(paper.id, { status: 'closed', exit: 1075, exitDate: '2027-01-15', exitReason: 'target' })
  const again = await addTrade({ ...alfa, kind: 'real', planId: '2027-02-10-ALFA-20' })
  expect(new Set([paper.id, real.id, again.id]).size).toBe(3)
  expect(paper.planId).toBe(real.planId)
  expect((await getTrade(real.id))?.status).toBe('open')       // closing one leaves the other alone
})
test('refuses a trade that does not hold together', async () => {
  await expect(addTrade({ ...alfa, status: 'open', fill: null })).rejects.toThrow()
  await expect(addTrade({ ...alfa, status: 'closed', exit: null })).rejects.toThrow()
  await expect(addTrade({ ...alfa, shares: 1.5 })).rejects.toThrow()
})
```

- [x] **Step 2: Run** `npx vitest run src/data/repositories/trades.test.ts`. Expected: FAIL.
- [x] **Step 3: Implement.** `id` is `crypto.randomUUID()`. Never look a trade up by `planId`. `TradeSchema` checks: `open` needs `fill` and `fillDate`; `closed` also needs `exit`, `exitDate` and `exitReason`; `shares` is a whole number above 0; prices are above 0; `notes` has at most 5,000 characters.
- [x] **Step 4: Run again.** Expected: PASS.
- [x] **Step 5: Commit** `feat(phase-6): store trades`

---

### Task 6.2: The trade rule in TypeScript

**Files:**
- Modify: `src/domain/rule.ts`
- Test: `src/domain/rule.test.ts`

**Interfaces:**
- Consumes: `fixtures/rule/cases.json`.
- Produces: `follow(plan, sessions, filledAt?)` as in the master plan, and:

```ts
export interface RuleOutcome { status: 'waiting' | 'not_filled' | 'open' | 'closed'; fill: number | null; exit: number | null;
  exitDate: string | null; reason: 'target' | 'stop' | 'time' | null; r: number | null; session: number }
```

- [x] **Step 1: Write the failing test.** Run every case in the file and compare all fields, with `exit_date` read as `exitDate` and `r` to 6 decimals. Then:

```ts
test('with a real purchase price, the entry session cannot refuse the trade', () => {
  const never = bar('2027-01-12', [1020, 1030, 1012.6, 1025, 1000])
  expect(follow(plan, [never]).status).toBe('not_filled')
  expect(follow(plan, [never], 1012.5)).toMatchObject({ status: 'open', fill: 1012.5, session: 1 })
})
```

- [x] **Step 2: Run** `npx vitest run src/domain/rule.test.ts`. Expected: FAIL.
- [x] **Step 3: Implement** the same steps in the same order as `follow` in `engine/swing/trade.py`. If a case fails, the Python version and the spec decide, never the TypeScript.
- [x] **Step 4: Run again.** Expected: PASS for every case.
- [x] **Step 5: Commit** `feat(phase-6): follow a trade on the device`

---

### Task 6.3: Advice

**Files:**
- Create: `src/domain/advice.ts`
- Test: `src/domain/advice.test.ts`

**Interfaces:**
- Consumes: `follow`, `sessionAfter`, `sessionTimes`, `stockholmTime`, `formatDay`, `formatMoney`, `MarketInfo`, `PriceRow`.
- Produces:

```ts
export type AdviceKind = 'place_order' | 'ask_bought' | 'not_filled' | 'set_exits' | 'hold' | 'no_exit_yet'
  | 'exit_stop' | 'exit_target' | 'exit_locked' | 'exit_time' | 'paused'
export interface Advice { kind: AdviceKind; text: string; ifNo: string | null; asks: 'bought' | 'exits_set' | 'sold' | null
  day: number; since: string | null; price: number | null      // the rule's date and price, used to fill in the form
  earnings: string | null }                                    // the earnings_soon text, only beside hold
export function tradeSessions(t: Trade, market: MarketInfo, prices: PriceRow | undefined): (RuleBar | null)[]
export function adviceFor(t: Trade, market: MarketInfo, prices: PriceRow | undefined, now: number, resultsOn?: string): Advice
export function applySplits(t: Trade, prices: PriceRow, tick: number): Trade
```

- [x] **Step 1: Write the failing test** as a table. `now` is 14:00 Stockholm time on the last session given. "Confirmed" means `exitsSetAt` is set.

| Trade and sessions from 12 Jan | kind | text, and other fields |
| --- | --- | --- |
| ordered, none, now 11 Jan | `place_order` | "Buy at ₹1,012.50 or less, delivery, next session only." |
| ordered, none, now 12 Jan 11:00 | `ask_bought` | "Did you buy Alfa Industries?", `price` null |
| ordered, `q` | `ask_bought` | `price` 1000 |
| ordered, `[1020, 1030, 1012.6, 1025, 1000]` | `not_filled` | "Not bought. Do not chase it." |
| open, 1 × `q` | `no_exit_yet` | "You cannot sell yet. The stop starts on Thu 14 Jan." |
| open, 2 × `q` | `set_exits` | "Set your standing sell order now: stop ₹950.00, target ₹1,075.00, 77 shares." |
| open, confirmed, 2 × `q` | `no_exit_yet` | same text as day 1 |
| open, confirmed, 6 × `q` | `hold` | "Hold, day 6 of 20." |
| the same, `resultsOn` 2027-01-22 | `hold` | `earnings` "Results on Fri 22 Jan. Decide: sell before the report, or accept a jump past your stop." |
| the same, `resultsOn` 2027-01-25 | `hold` | `earnings` null |
| 3 × `q`, `[1000, 1005, 949, 960, 1000]` | `exit_stop` | "The price reached your stop. Did your broker sell?", `ifNo` "Place a sell order for the next opening now.", `since` 2027-01-15, `price` 950 |
| 3 × `q`, `[1040, 1080, 1035, 1070, 1000]` | `exit_target` | "The price reached your target. Did your broker sell?", `ifNo` "Sell at the next opening.", `price` 1075 |
| 3 × `q`, `[940, 940, 940, 940, 300]` | `exit_locked` | "There may be no buyers today. Place the sell order again for the next session, and expect a lower price." |
| the same, then `[920, 930, 915, 925, 1000]` | `exit_stop` | `since` 2027-01-18, `price` 920 |
| confirmed, 19 × `q` | `exit_time` | "Sell in the next session, before 11:00, and cancel your standing order.", `asks` null |
| confirmed, 20 × `q` | `exit_time` | "Tue 9 Feb was the last day. Did you sell?", `ifNo` "Sell at the next opening, and cancel your standing order.", `asks` 'sold' |
| `breaks: ['2027-01-14']`, 3 × `q` | `paused` | "Check the new prices at your broker before doing anything." |

```ts
test('the app was not opened for several days: the first exit counts', () => {
  const s = [q, q, q, [1000, 1005, 949, 960, 1000], q, q, [1000, 1080, 990, 1070, 1000]]
  expect(adviceFor(open, ...market(s), at('2027-01-20'))).toMatchObject({ kind: 'exit_stop', since: '2027-01-15', price: 950 })
})
test('a 1:1 bonus issue rescales the trade once, and asks for new exits', () => {
  const row = { ...prices(6), splits: [{ date: '2027-01-18', ratio: 2 }] }
  const t = applySplits(confirmed, row, 0.05)
  expect(t).toMatchObject({ shares: 154, fill: 505, exitsSetAt: null, splitsApplied: ['2027-01-18'] })
  expect(t.plan).toMatchObject({ limit: 506.25, stop: 475, target: 537.5, atr: 12.5, tick: 0.05 })
  expect(applySplits(t, row, 0.05)).toEqual(t)
})
test('a dividend above 2% asks again with the same prices, a smaller one does not', () => {
  expect(withDividend('2027-01-18', 21).text).toBe('Set your standing sell order now: stop ₹950.00, target ₹1,075.00, 77 shares.')
  expect(withDividend('2027-01-18', 20).kind).toBe('hold')            // 1.99% of the close before, 1,005
})
```

  Also: a last session in July gives "before 12:00".
- [x] **Step 2: Run** `npx vitest run src/domain/advice.test.ts`. Expected: FAIL.
- [x] **Step 3: Implement.** `tradeSessions` lists every market session from `entryDate` to `market.signalDate`, with `null` when the stock has no bar or volume 0. An open trade passes its own `fill` to `follow`. First match wins:
  1. A break on or after the entry date: `paused`.
  2. Ordered: before the entry session closes, `place_order`. After it, `not_filled` when the rule says so, otherwise `ask_bought`.
  3. The rule has closed the trade: `exit_stop`, `exit_target` or `exit_time`.
  4. The last bar is locked, from session 3: at or below the stop `exit_locked`, at or above the target `exit_target` (there the broker can sell).
  5. Day `hold` or later without an exit: the second `exit_time` text. Day `hold − 1`: the first one.
  6. From session 2, not confirmed, or confirmed before the close of a later dividend above 2%: `set_exits`.
  7. Sessions 1 and 2: `no_exit_yet`. Otherwise `hold`.

  `ratio` is new shares for one old share. `applySplits` uses splits after `signalDate` that are not in `splitsApplied`: divide the prices, `fill` and `atr`, multiply the shares and round them down, round stop and target to the nearest tick and the limit down. The caller passes the `tick` of the row in `latest`, or `plan.tick` when the stock has left the list.
- [x] **Step 4: Run again.** Expected: PASS.
- [x] **Step 5: Commit** `feat(phase-6): say what to do with each trade`

---

### Task 6.4: Updated chances

**Files:**
- Create: `src/domain/replay.ts`
- Test: `src/domain/replay.test.ts`

**Interfaces:**
- Consumes: `follow`, `fixtures/replay/cases.json`.
- Produces:

```ts
export function seedOf(text: string): number                  // FNV-1a over the UTF-8 bytes, 32 bit
export function randomFrom(seed: number): () => number         // mulberry32, 0 to below 1
export function replay(input: { plan: RulePlan; fill: number; sessions: (RuleBar | null)[]; history: RuleBar[]; key: string; runs?: number }): Odds
```

- [x] **Step 1: Write the failing test.** Every case in `fixtures/replay/cases.json` matches to 6 decimals. Then:

```ts
expect(seedOf('foobar')).toBe(3214735720)
expect(randomFrom(0)()).toBeCloseTo(0.26642920868471265, 15)
expect(replay(input)).toEqual(replay(input))                   // same key, same answer
const o = replay(input)
expect(o.target + o.stop + o.time).toBeCloseTo(1, 12)
```

- [x] **Step 2: Run** `npx vitest run src/domain/replay.test.ts`. Expected: FAIL.
- [x] **Step 3: Implement** the same steps as `engine/swing/replay.py`. `key` is `` `${planId}|${date of the last session}` ``, and `runs` is 2000. From the last 250 bars, take open, high, low and close as logarithms of their ratio to the previous close, and subtract the average close-to-close logarithm from all four. In every run draw exactly `hold + 5 − sessions.length` times with `Math.floor(random() * n)`, also when the trade ends early, or the random numbers no longer match the fixture. For each draw, build the bar from the last simulated close, and pass real and simulated sessions together to `follow` with `fill`. `se` is `√(p(1 − p) ÷ runs)` with `p` the share of runs with `r` above 0. If the Phase 3 file describes a step differently, that file wins, because the fixtures come from it.
- [x] **Step 4: Run again.** Expected: PASS, and one replay takes under 200 ms on the Mac.
- [x] **Step 5: Commit** `feat(phase-6): update the chances of open trades`

---

### Task 6.5: "I bought this"

**Files:**
- Create: `src/features/trades/BoughtSheet.tsx`, `BoughtQuestion.tsx`, `useTrades.ts`, `TradesScreen.tsx` (name, advice and question of each trade. Task 6.6 completes it)
- Modify: `src/app/routes.tsx` (`/trades`), `src/features/stock/PlanTab.tsx`, `src/features/today/usePlans.ts`, `e2e/helpers.ts`
- Test: `e2e/bought.spec.ts`

**Interfaces:**
- Consumes: Tasks 6.1 and 6.3, `planView`, `CostForm`, `parseNumber`.
- Produces: `useTrades(): { status; trades: { trade: Trade; advice: Advice }[] }`, which also stores the result of `applySplits`, and the e2e helper `seedTrades(page, trades: Trade[])`, which writes to IndexedDB and reloads.

- [x] **Step 1: Write the failing e2e spec**
  1. "I bought this" on ALFA opens a sheet with "Paper" (selected) and "Real money", 77 shares, and "Save as ordered". Saving shows the trade in Trades with the `place_order` text.
  2. After the entry session (a seeded ordered trade), Trades asks "Did you buy Alfa Industries?" with **Yes**, **Partly** and **No**. Yes asks for the price, filled in with the rule's price. `1 010,00` is accepted.
  3. Partly also asks for the number of shares, and refuses 0 and more than 77.
  4. No sets `not_filled` and shows "Not bought. Do not chase it."
  5. `not_filled` found by the rule offers "I did buy it", which opens the same form.
  6. "Costs for this trade" opens `CostForm` with the saved costs. A change applies to this trade only.
  7. The button is missing when the list is stale or the row has an older date. With 5 open trades of that kind the sheet warns "You already have 5 open trades, your own limit." and still saves.
- [ ] **Step 2: Run** `npx playwright test e2e/bought.spec.ts`. Expected: FAIL.
- [x] **Step 3: Implement.** Save a copy of the plan and the costs, `fillDate` = `plan.entryDate`, and `fxAtBuy` = `1 / perSek` of the day it is answered.
- [ ] **Step 4: Run at three projects.** Expected: PASS.
- [x] **Step 5: Commit** `feat(phase-6): record a purchase`

---

### Task 6.6: Trades, and "I sold this"

**Files:**
- Create: `src/features/trades/TradeScreen.tsx`, `AdviceCard.tsx`, `SoldSheet.tsx`, `src/domain/tradeResult.ts`
- Modify: `src/features/trades/TradesScreen.tsx`, `src/app/routes.tsx` (`/trades/:id`), `scripts/make-example.ts`, `package.json`, `.gitignore` (`.data-later/`)
- Test: `src/domain/tradeResult.test.ts`, `e2e/trades.spec.ts`

**Interfaces:**
- Consumes: Tasks 6.3 to 6.5, `chanceOf`, `market.par`.
- Produces:

```ts
export function tradeResult(t: Trade, price: number, fxNow: number): { costs: number; profit: number; r: number; profitSek: number; fromRate: number }
// r is after costs: profit ÷ (shares × 2 × ATR). For a closed trade pass its exit and fxAtSell.
```

- [x] **Step 1: Write the failing unit test**

```ts
const x = tradeResult(alfa, 1075, 0.114)
expect(x.costs).toBeCloseTo(193.4907, 4)
expect(x.profit).toBeCloseTo(4811.5093, 4)
expect(x.r).toBeCloseTo(1.249743, 6)
expect(x.profitSek).toBeCloseTo(610.7281, 4)
expect(x.fromRate).toBeCloseTo(62.216, 4)                       // 77 × 1010 × (0.114 − 0.1132)
expect(tradeResult({ ...alfa, realCosts: 210 }, 1075, 0.114).profit).toBeCloseTo(4795, 6)
```

  `perSek` for the costs is `1 / fxAtBuy`. `realCosts` replaces the calculated costs. The formula for `fromRate` is in Task 6.7.
- [x] **Step 2: Write the failing e2e spec.** `make-example.ts` also writes `fixtures/contract-later/`: signal date 2027-01-15, `beatsPar` false, and ALFA from 12 Jan `[1010, 1015, 1000, 1005]`, `q`, `q`, `[1040, 1080, 1035, 1070]`. Copy the other files of `fixtures/contract/` into it, because `seal.mjs` refuses a folder without the published record. `npm run example` then also runs `rm -rf .data-later && cp -R .data .data-later` and seals `fixtures/contract-later` into it. Sealing over a copy keeps the salt, so the device keeps its key. The spec serves `.data-later/` with `page.route('**/data/**')` and `serviceWorkers: 'block'`.
  1. **Order to exit:** order ALFA on 11 Jan. Open the app on 15 Jan at 14:00. Answer Yes with 1 010. The trade now shows "The price reached your target. Did your broker sell?" Yes, 1 075: it moves to Closed with "+₹4,812" and "+1.25R".
  2. No on that question shows "Sell at the next opening." and the question stays at the top after a reload.
  3. `set_exits` has the button "I have set it". Afterwards the text is gone. It also says "Your broker may need a signed DDPI, or the order is rejected." and "Choose a market order with price protection if your broker has it. Otherwise set the limit at ₹937.50.", which is half an ATR below the stop.
  4. A `hold` trade shows "Hold, day 6 of 20.", the result so far, and the updated chance with "par for a new trade is 46%" beside it.
  5. "I sold this" is always available from session 1. It asks price, date (a session from the entry to today), reason (Target, Stop, Last day, Other) and optionally "All charges for buying and selling, if you know them".
  6. Order of the list: questions first, then `set_exits`, then the rest by last day. Paper and real have separate headings and separate totals.
  7. A closed trade can be edited and deleted. Deleting asks "Delete this trade?" first. Notes are saved and shown again.
  8. With this later data, Today shows "These chances are close to par. Treat the order as a rough ranking."
- [ ] **Step 3: Run both.** Expected: FAIL.
- [x] **Step 4: Implement.** `exitReason` is filled in from the advice. The replay runs once per trade and list date, after the first paint. Leave the updated chance out if Kul decided so in `docs/DECISIONS.md` (Task 3.9). When the newest bar is older than the list, show "Last price from" and its day.
- [ ] **Step 5: Run at three projects,** plus axe on `/trades` and one trade. Expected: PASS, 0 violations.
- [x] **Step 6: Commit** `feat(phase-6): follow and close trades`

---

### Task 6.7: Portfolio sums and free cash

**Files:**
- Create: `src/domain/portfolio.ts`
- Modify: `src/domain/types.ts` (add `Holding` from the master plan, and `rates` in `SettingValues`), `src/features/today/usePlans.ts`
- Test: `src/domain/portfolio.test.ts`

**Interfaces:**
- Consumes: `Trade`, `Holding`, `tradeResult`, `tradeCosts`.
- Produces:

```ts
// SettingValues.rates: Record<string, { sek: number; date: string }>, default {}. Kronor for one unit, typed by Kul.
export interface Position { id: string; source: 'trade' | 'holding'; symbol: string | null; name: string; sector: string; currency: string;
  valueSek: number; profitSek: number; fromRateSek: number; priceDate: string; lossAtStopSek: number | null }
export interface Portfolio { positions: Position[]; valueSek: number; valueInr: number; profitSek: number; fromRateSek: number;
  bySector: { name: string; share: number }[]; byCurrency: { name: string; share: number }[]
  riskSek: number; withoutStop: string[]; missingRate: string[] }
export function portfolio(kind: 'paper' | 'real', input: { trades: Trade[]; holdings: Holding[]; closes: Record<string, { price: number; date: string }>;
  industries: Record<string, string>; perSek: number; rates: SettingValues['rates'] }): Portfolio
export function freeCash(kind: 'paper' | 'real', trades: Trade[], accountInr: number): number
```

**The exact sums,** for quantity `q`, price paid `a`, price now `x`, costs `k` in the currency of the position, and kronor per unit when bought `f0` and now `f1`:

```text
value       = q × x × f1
fromRate    = q × a × (f1 − f0)
profit      = value − q × a × f0 − k × f1
f1 for INR  = 1 ÷ perSek,  for SEK = 1,  for other currencies = rates[currency].sek
lossAtStop  = (q × (a − stop) + k) × f1, only for open trades, compared with the price paid
valueInr    = valueSek × perSek
```

- [ ] **Step 1: Write the failing test** with this hand-made example and `perSek` 8:

| Position | q | a | x | f0 | f1 | k | value | profit | fromRate |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Open real trade ALFA, stop 950, `feeFixed` 100 and all else 0 | 100 | 1,000 | 1,100 | 0.12 | 0.125 | ₹200 | 13,750 kr | 1,725 kr | 500 kr |
| Holding in SEK, "Funds" | 50 | 200 | 220 | 1 | 1 | 0 | 11,000 kr | 1,000 kr | 0 |
| Holding in USD, "Technology" | 10 | 100 | 120 | 10 | 9.4 | 0 | 11,280 kr | 1,280 kr | −600 kr |

```ts
expect(p.valueSek).toBeCloseTo(36030, 6);  expect(p.valueInr).toBeCloseTo(288240, 6)
expect(p.profitSek).toBeCloseTo(4005, 6);  expect(p.fromRateSek).toBeCloseTo(-100, 6)
expect(p.byCurrency.map((c) => [c.name, Math.round(c.share * 1000) / 10])).toEqual([['INR', 38.2], ['USD', 31.3], ['SEK', 30.5]])
expect(p.riskSek).toBeCloseTo(650, 6);     expect(p.withoutStop).toHaveLength(2)
expect(portfolio('paper', input).positions).toEqual([])          // holdings are always real
expect(freeCash('real', [alfa], 500000)).toBeCloseTo(422137.687, 3)
expect(freeCash('paper', [alfa], 500000)).toBe(500000)           // alfa is a real trade
```

- [ ] **Step 2: Run** `npx vitest run src/domain/portfolio.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Only `open` trades count in the portfolio. `freeCash` subtracts, for `ordered` and `open` trades of that kind, shares × (`fill`, or the limit when ordered) plus the cost to buy, and is never below 0. A holding with a symbol in today's list uses that close, otherwise `typedPrice`. A position without a rate is left out of the totals and named in `missingRate`. `usePlans` now passes the real free cash for `real`, and the sheet of Task 6.5 recalculates for the chosen kind.
- [ ] **Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(phase-6): add up the portfolio`

---

### Task 6.8: Portfolio and holdings

**Files:**
- Create: `src/data/repositories/holdings.ts`, `src/features/portfolio/PortfolioScreen.tsx`, `HoldingForm.tsx`, `SplitBars.tsx`
- Modify: `src/app/routes.tsx` (`/portfolio`), `src/domain/types.ts`
- Test: `src/data/repositories/holdings.test.ts`, `e2e/portfolio.spec.ts`

**Interfaces:**
- Consumes: Task 6.7.
- Produces: `addHolding`, `updateHolding`, `deleteHolding`, `listHoldings`, with the same shapes as in `trades.ts`, and `HoldingSchema` in `src/domain/types.ts`.

- [ ] **Step 1: Write the failing tests.** The repository refuses quantity 0, a future `buyDate` and a currency that is not three capital letters. The e2e spec:
  1. An empty portfolio shows "Open trades appear here by themselves. Add what you already own."
  2. Adding a holding asks for name or symbol, number, average price, currency, sector, purchase date and "Kronor for one unit that day" (hidden and 1 for SEK). For a symbol in the list the price comes by itself. Otherwise "Price now" is asked, and its date is shown.
  3. The three positions above, with a USD rate of 9.4 and the example data (ALFA at 1,000, `perSek` 8.832), give "33,602 kr", "₹296,777", "Profit after costs 1,580 kr" and "of which exchange rate −1,278 kr".
  4. For USD without a rate: "Enter today's rate for USD to include it."
  5. "If every stop is hit: −589 kr, compared with what you paid", and under it the holdings without a stop.
  6. Switching between Real money and Paper never shows a sum of both. At 390 px the parts are stacked, at 1280 px the table and splits are side by side.
- [ ] **Step 2: Run both.** Expected: FAIL.
- [ ] **Step 3: Implement.** Sector for trades is the row's `industry`, or "Other" when the stock has left the list. The five largest positions are listed first. Bars carry their name and percentage as text.
- [ ] **Step 4: Run at three projects,** plus axe on `/portfolio`. Expected: PASS, 0 violations.
- [ ] **Step 5: Commit** `feat(phase-6): add the portfolio`

---

### Task 6.9: Backup file and CSV

**Files:**
- Modify: `src/data/backup/{schema,export,import}.ts` (from Task 0.3), `src/data/repositories/database.ts`
- Create: `src/domain/csv.ts`, `src/domain/backupReminder.ts`
- Test: `src/data/backup/backup.test.ts`, `src/domain/csv.test.ts`, `src/domain/backupReminder.test.ts`

**Interfaces:**
- Consumes: `TradeSchema`, `HoldingSchema`, and `../learn-swedish/src/domain/backupReminder.ts` as a pattern.
- Produces (`schemaVersion` stays 1, because no version 1 file with trades exists yet):

```ts
export interface Backup { format: 'above-par-backup'; schemaVersion: 1; exportedAt: number; appVersion: string;
  data: { trades: Trade[]; holdings: Holding[]; watchlist: { symbol: string; updatedAt: number }[]; settings: Setting[] } }
export interface BackupSummary { trades: number; holdings: number; watched: number; settings: number; exportedAt: number; appVersion: string }
export function buildBackup(appVersion: string, now?: number): Promise<Backup>
export function parseBackup(text: string, now?: number): { ok: true; backup: Backup } | { ok: false; error: string }
export function mergeBackup(b: Backup): Promise<void>          // the newer updatedAt wins, nothing is deleted
export function replaceWithBackup(b: Backup): Promise<void>    // everything except the key
export function backupFileName(now: number): string            // 'above-par-2027-01-11.json'
export function tradesCsv(trades: Trade[]): string
export function oldestChangeSince(at: number | null): Promise<number | null>   // database.ts: lowest updatedAt after `at` in trades, holdings and watchlist
export function backupOverdue(s: { oldestUnsavedAt: number | null; now: number }): boolean    // after 14 days
```

- [ ] **Step 1: Write the failing tests**
  - A backup of a full database, restored into an empty one, gives equal tables.
  - The text of a backup contains neither `"keys"` nor the word `passphrase`, and after `replaceWithBackup` the row in `keys` is still there.
  - Merge keeps the newer copy, in both directions. A merge never takes `lastBackupAt` from the file. A replace does.
  - Refused, with nothing written: text that is not JSON, another `format`, a newer `schemaVersion`, an unknown field, over 20 MB, and a time more than one day in the future.
  - `tradesCsv` gives this header, and a note `=1+1` becomes `'=1+1`:

```text
kind,status,symbol,name,signal_date,entry_date,hold_sessions,shares,limit,stop,target,bought_at,bought_on,sold_at,sold_on,reason,costs_inr,profit_inr,result_r,sek_per_inr_bought,sek_per_inr_sold,profit_sek,notes
```

- [ ] **Step 2: Run** `npx vitest run src/data/backup src/domain/csv.test.ts src/domain/backupReminder.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Write in one transaction. The CSV uses commas, a decimal point, CRLF, a UTF-8 byte order mark, and quotes around fields with a comma, quote or line break. Text starting with `=`, `+`, `-` or `@` gets a `'` in front. Result columns stay empty until a trade is closed.
- [ ] **Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(phase-6): save and read backups`

---

### Task 6.10: Backup in the app

**Files:**
- Create: `src/features/today/BackupReminder.tsx`, `src/features/settings/ExportTrades.tsx`
- Modify: `src/features/settings/{BackupSection,ImportBackup}.tsx`, `src/features/more/DataScreen.tsx`, `src/features/today/TodayScreen.tsx`
- Test: `e2e/backup.spec.ts`

**Interfaces:**
- Consumes: Task 6.9, `saveFile` from `src/platform/share.ts`, `RestoreScreen` and `dataMarker` from Phase 0.
- Produces: nothing for later tasks.

- [ ] **Step 1: Write the failing e2e spec**
  1. "Save backup" downloads `above-par-2027-01-11.json`. "Export trades (CSV)" downloads `above-par-trades-2027-01-11.csv`.
  2. Opening a backup first shows what is in it: "3 trades, 2 holdings, 4 watched stocks", then "Add to what is here" (selected) and "Replace everything here". Replace asks once more.
  3. A damaged file shows the reason and changes nothing.
  4. A change that is 15 days old without a backup shows a reminder on Today. Saving removes it.
  5. With `par.hadData` set to `1` in `localStorage` and an empty database, the app opens "Your data is missing". Opening a backup there brings back trades, holdings and stars.
- [ ] **Step 2: Run** `npx playwright test e2e/backup.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** The reminder follows `../learn-swedish/src/features/today/BackupReminder.tsx`. A restore reloads settings and trades without a restart.
- [ ] **Step 4: Run at three projects.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(phase-6): move data between devices`

---

## Acceptance

- [ ] A trade can be followed from order to exit with a fixed clock: `npx playwright test e2e/trades.spec.ts`, all three projects
- [ ] Every row of the exit table has a test: `npx vitest run src/domain/advice.test.ts`
- [ ] Both languages follow the same rule and replay: `npm run test:engine && npx vitest run src/domain/rule.test.ts src/domain/replay.test.ts`
- [ ] Portfolio totals match the hand-made example: `npx vitest run src/domain/portfolio.test.ts`
- [ ] No request leaves the site while trades and holdings are entered: `npx playwright test e2e/privacy.spec.ts`, extended with one trade and one holding
- [ ] `npm run verify` and `npm run test:e2e` pass
- [ ] **[HUMAN]** Kul saves a backup on the Mac, sends it to the iPhone, and opens it there. Trades, holdings, stars and costs are the same on both.
- [ ] **[HUMAN]** Kul records one paper trade on the iPhone before 20:30 and answers "Did you buy" the next day

**Phase done:** update `docs/PROGRESS.md`, commit, ask Kul before pushing `main`, and stop for the go-ahead.
