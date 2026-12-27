# Phase 5: Today, Stock, Watchlist and What-if

**Goal:** Kul opens the app, sees the ranked list with chances after personal costs, opens a stock, and reads a complete plan: highest price, stop, target, last day, shares and cost.

**Read first:** the master plan, and in the spec "Costs", "The percentages", "Position size and what-if", "Screens" and the times in "How it works".

**Before you start:** Phases 0 to 4 are done, and Kul has made the decision at the end of Phase 3. The app can unlock and read `latest` and `prices`.

**Order:** 5.1 to 5.6 are pure code or storage, 5.7 is example data, 5.8 to 5.12 are screens. Screens are tested with Playwright only. "At three projects" means `iphone-webkit`, `desktop-webkit` and `desktop-chromium`.

**New domain file in this phase:** `src/domain/planView.ts` (Task 5.4), already in the master plan.

---

### Task 5.1: Numbers in and out

**Files:**
- Create: `src/domain/numbers.ts`
- Modify: `src/domain/format.ts` (copied in Phase 0. Remove functions that nothing uses.)
- Test: `src/domain/numbers.test.ts`, `src/domain/format.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces:

```ts
// numbers.ts
export type ParsedNumber = { ok: true; value: number } | { ok: false; reason: 'empty' | 'format' | 'decimals' }
export function parseNumber(text: string, maxDecimals: number): ParsedNumber
export const NUMBER_ERRORS: Record<'empty' | 'format' | 'decimals', string>
// format.ts
export function formatMoney(amount: number, currency: 'INR' | 'SEK', decimals?: 0 | 2): string   // default 0
export function formatPercent(chance: number): string      // 0.4738 -> '47%'
export function formatR(r: number): string                 // 0.0758 -> '+0.08R'
export function formatDay(date: string): string            // '2027-01-12' -> 'Tue 12 Jan'
```

- [x] **Step 1: Write the failing tests**

```ts
// numbers.test.ts
const ok = (text: string, max = 4) => parseNumber(text, max)
test.each([
  ['0', 0], ['0,25', 0.25], ['0.25', 0.25], ['1012,50', 1012.5], ['1 012,50', 1012.5],
  ['1\u00a0012,50', 1012.5], ['1\u202f012,50', 1012.5], [' 500 000 ', 500000], ['0,1187', 0.1187],
])('reads %s', (text, value) => expect(ok(text)).toEqual({ ok: true, value }))
test.each(['1.012,50', '1,012.50', '1 0125', '12 34', '-1', '1e3', 'abc', '0,', ',5', '₹50'])(
  'refuses %s', (text) => expect(ok(text)).toEqual({ ok: false, reason: 'format' }))
test('refuses nothing and too many decimals', () => {
  expect(ok('  ')).toEqual({ ok: false, reason: 'empty' })
  expect(ok('1,012', 2)).toEqual({ ok: false, reason: 'decimals' })   // a price: never read as 1.012
})
// format.test.ts
expect(formatMoney(62000, 'INR')).toBe('₹62,000')
expect(formatMoney(5400, 'SEK')).toBe('5,400 kr')
expect(formatMoney(1012.5, 'INR', 2)).toBe('₹1,012.50')
expect(formatMoney(-3249.69, 'INR')).toBe('−₹3,250')
expect(formatMoney(-456.2, 'SEK')).toBe('−456 kr')
expect(formatMoney(-0.2, 'INR')).toBe('₹0')
expect(formatPercent(0.4738)).toBe('47%')
expect(formatR(0.0758)).toBe('+0.08R')
expect(formatR(-0.0504)).toBe('−0.05R')
expect(formatR(0.001)).toBe('0.00R')
expect(formatDay('2027-01-12')).toBe('Tue 12 Jan')
```

- [x] **Step 2: Run** `npx vitest run src/domain/numbers.test.ts src/domain/format.test.ts`. Expected: FAIL, modules not found.
- [x] **Step 3: Implement both files.** `parseNumber`: trim, then accept only `digits`, or groups `1-3 digits (space 3 digits)+`, each with an optional `,` or `.` and digits. A space is U+0020, U+00A0 or U+202F. One decimal mark at most. Error texts:

```ts
empty: 'Enter a number.'
format: 'Use one decimal mark, and only a space between thousands. Example: 1 012,50'
decimals: 'Too many decimals.'
```

  `format.ts` uses `Intl.NumberFormat('en-GB')`, the minus sign U+2212, and a fixed English day and month list (no device locale). `formatDay` reads the date text and never converts a time zone.
- [x] **Step 4: Run the same command.** Expected: PASS.
- [x] **Step 5: Commit** `feat(phase-5): read and show numbers`

---

### Task 5.2: Costs

**Files:**
- Create: `src/domain/costs.ts`, `fixtures/costs/cases.json`
- Test: `src/domain/costs.test.ts`

**Interfaces:**
- Consumes: `Hold` from `contract.ts`, `parseNumber`, `NUMBER_ERRORS`.
- Produces: `CostSettings`, `tradeCosts`, `costR`, `breakEven`, `INDIA_STANDARD` as in the master plan, and:

```ts
export type CostKey = Exclude<keyof CostSettings, 'feeCurrency'>
export const COST_FIELDS: readonly { key: CostKey; label: string; hint?: string; max: number | null }[]
export type CostDraft = Record<CostKey, string> & { feeCurrency: 'trade' | 'SEK' }
export function readCostDraft(draft: CostDraft): { ok: true; costs: CostSettings } | { ok: false; errors: Partial<Record<CostKey, string>> }
```

- [x] **Step 1: Write `fixtures/costs/cases.json`.** Shape: `{ name, costs: CostSettings, expected: { buy, sell, custody, total, costR, breakEven, gainAtTarget, lossAtStop } }[]`. Every case is the spec's plan: 50 shares bought at 1,012.50, `atr` 25, `tick` 0.10, `hold` 20, `perSek` 8.832, stop 950, target 1,075. "Resident" means every field 0 except `feeTaxPct` 18, `buyPct` 0.1187, `sellPct` 0.1037, `sellFixed` 15.34, and `feeCurrency` `'trade'`.

| name | costs | buy | sell | custody | total | costR | breakEven | gainAtTarget | lossAtStop |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| resident | resident | 60.091875 | 67.838125 | 0 | 127.93 | 0.051172 | 1015.10 | 2993.8294 | 3249.6894 |
| nri-non-pis | resident + feePct 0.5, feeMax 50, fxPct 0.25, spreadPct 0.05 | 270.966875 | 278.713125 | 0 | 549.68 | 0.219872 | 1023.60 | 2562.7044 | 3662.0644 |
| fee-fixed | resident + feeFixed 10 | 71.891875 | 79.638125 | 0 | 151.53 | 0.060612 | 1015.60 | 2970.2294 | 3273.2894 |
| fee-fixed-sek | resident + feeFixed 5, feeCurrency SEK | 112.200675 | 119.946925 | 0 | 232.1476 | 0.092859 | 1017.20 | 2889.6118 | 3353.9070 |
| fee-per-share | resident + feePerShare 0.2 | 71.891875 | 79.638125 | 0 | 151.53 | 0.060612 | 1015.60 | 2970.2294 | 3273.2894 |
| fee-pct | resident + feePct 0.1 | 119.829375 | 127.575625 | 0 | 247.405 | 0.098962 | 1017.50 | 2870.6669 | 3365.4769 |
| fee-min | resident + feePct 0.1, feeMin 100 | 178.091875 | 185.838125 | 0 | 363.93 | 0.145572 | 1019.80 | 2757.8294 | 3485.6894 |
| custody | resident + holdPct 0.3 | 60.091875 | 67.838125 | 11.650685 | 139.580685 | 0.055832 | 1015.30 | 2982.1787 | 3261.3401 |
| all-zero | every field 0 | 0 | 0 | 0 | 0 | 0 | 1012.50 | 3125 | 3125 |

- [x] **Step 2: Write the failing test**

```ts
test.each(cases)('$name', ({ costs, expected }) => {
  const t = { shares: 50, buyPrice: 1012.5, hold: 20 as const, perSek: 8.832 }
  const flat = tradeCosts(costs, { ...t, sellPrice: 1012.5 })
  for (const k of ['buy', 'sell', 'custody', 'total'] as const) expect(flat[k]).toBeCloseTo(expected[k], 4)
  expect(costR(costs, { ...t, atr: 25 })).toBeCloseTo(expected.costR, 6)
  expect(breakEven(costs, { ...t, tick: 0.1 })).toBeCloseTo(expected.breakEven, 6)
  expect(50 * 62.5 - tradeCosts(costs, { ...t, sellPrice: 1075 }).total).toBeCloseTo(expected.gainAtTarget, 3)
  expect(50 * 62.5 + tradeCosts(costs, { ...t, sellPrice: 950 }).total).toBeCloseTo(expected.lossAtStop, 3)
})
const zero: CostDraft = { feePct: '0', feeFixed: '0', feePerShare: '0', feeMin: '0', feeMax: '0', feeTaxPct: '0',
  buyPct: '0', sellPct: '0', sellFixed: '0', fxPct: '0', spreadPct: '0', holdPct: '0', feeCurrency: 'trade' }
test('0 is accepted, an empty field is not', () => {
  expect(readCostDraft(zero).ok).toBe(true)
  expect(readCostDraft({ ...zero, fxPct: '' })).toEqual({ ok: false, errors: { fxPct: 'Enter a number. Use 0 if your broker does not charge this.' } })
})
test('limits', () => {
  expect(readCostDraft({ ...zero, feePct: '10,1' })).toMatchObject({ errors: { feePct: 'Enter at most 10.' } })
  expect(readCostDraft({ ...zero, feeTaxPct: '18' }).ok).toBe(true)
  expect(readCostDraft({ ...zero, feeMin: '100', feeMax: '50' })).toMatchObject({ errors: { feeMax: 'The highest commission cannot be below the lowest.' } })
  expect(readCostDraft({ ...zero, feeMin: '100', feeMax: '0' }).ok).toBe(true)   // 0 means no upper limit
})
```

- [x] **Step 3: Run** `npx vitest run src/domain/costs.test.ts`. Expected: FAIL.
- [x] **Step 4: Implement `costs.ts`** with the formulas in the spec's "Costs" section. `custody` is charged for the full holding time. `breakEven` searches by bisection between `buyPrice` and `3 × buyPrice`, then rounds **up** to the tick (round to 9 decimals before the ceiling, so 1,012.50 stays 1,012.50). Do not round anything else. `COST_FIELDS` in this order, with the labels from the spec's table: `feePct`, `feeFixed`, `feePerShare`, `feeMin`, `feeMax`, `feeTaxPct`, `buyPct`, `sellPct`, `sellFixed`, `fxPct`, `spreadPct`, `holdPct`. `max` is 30 for `feeTaxPct`, 10 for the other percentages, and `null` for amounts. All fields allow 4 decimals.
- [x] **Step 5: Run the same command.** Expected: PASS, 9 cases and 2 tests.
- [x] **Step 6: Commit** `feat(phase-5): calculate trading costs`

---

### Task 5.3: Chances

**Files:**
- Create: `src/domain/odds.ts`
- Test: `src/domain/odds.test.ts`

**Interfaces:**
- Consumes: `Odds` from `contract.ts`.
- Produces: `Chance`, `chanceOf` as in the master plan, and:

```ts
export function shareAbove(timeQ: readonly number[], x: number): number   // share of last-day results above x, 0 to 1
export function compareChances(a: Chance, b: Chance): number              // best first
```

- [x] **Step 1: Write the failing test**

```ts
const timeQ = [-0.95, -0.62, -0.41, -0.22, -0.05, 0.1, 0.28, 0.47, 0.7, 0.98, 1.45]
const odds = { target: 0.33, stop: 0.4, time: 0.27, avgR: 0.127, se: 0.011, timeQ }
const par = { target: 0.32, stop: 0.42, time: 0.26, avgR: 0.086, se: 0.004, timeQ: timeQ.map((q) => q - 0.02) }
test('interpolates between the points', () => {
  expect(shareAbove(timeQ, 0.051172)).toBeCloseTo(0.532552, 6)
  expect(shareAbove(timeQ, -1)).toBe(1)
  expect(shareAbove(timeQ, 1.45)).toBe(0)
})
test('chance, range, par and average after costs', () => {
  const c = chanceOf(odds, par, 0.051172)
  expect(c.profit).toBeCloseTo(0.473789, 6)
  expect(c.low).toBeCloseTo(0.455749, 6)
  expect(c.high).toBeCloseTo(0.491829, 6)
  expect(c.par).toBeCloseTo(0.454997, 6)
  expect(c.avgR).toBeCloseTo(0.075828, 6)
  expect(c.abovePar).toBe(true)                                     // low is above par
  expect(chanceOf(odds, par, 0.219872).abovePar).toBe(false)
})
test('sorts by chance, then by average result', () => {
  const at = (profit: number, avgR: number) => ({ profit, avgR, low: 0, high: 0, par: 0, abovePar: false })
  expect([at(0.46, 0.2), at(0.48, 0.01), at(0.48, 0.05)].sort(compareChances).map((c) => c.avgR)).toEqual([0.05, 0.01, 0.2])
})
```

- [x] **Step 2: Run** `npx vitest run src/domain/odds.test.ts`. Expected: FAIL.
- [x] **Step 3: Implement.** `timeQ[i]` is the `i × 10`th percentile. Interpolate linearly between neighbours. `profit = target + time × shareAbove(timeQ, costR)`. `par` uses the same formula, the par odds and the **same** `costR`. The range is `profit ± 1.64 × se`, limited to 0 and 1.
- [x] **Step 4: Run again.** Expected: PASS.
- [x] **Step 5: Commit** `feat(phase-5): turn odds and costs into a chance`

---

### Task 5.4: Position size and the complete plan

**Files:**
- Create: `src/domain/rule.ts` (only the interfaces `RuleBar` and `RulePlan`. Task 6.2 adds `follow`), `src/domain/sizing.ts`, `src/domain/planView.ts`
- Test: `src/domain/sizing.test.ts`, `src/domain/planView.test.ts`

**Interfaces:**
- Consumes: Tasks 5.2 and 5.3, `LatestRow`, `MarketInfo`.
- Produces: `SizeLimits`, `positionSize` as in the master plan, and:

```ts
// planView.ts: everything a screen shows about one stock at one holding time
export interface PlanInputs { costs: CostSettings; limits: SizeLimits; hold: Hold; freeCash: number }
export interface PlanView { row: LatestRow; hold: Hold; plan: RulePlan; chance: Chance; size: ReturnType<typeof positionSize>;
  costs: { buy: number; sell: number; custody: number; total: number }; costR: number; breakEven: number;
  gainAtTarget: number; lossAtStop: number; averageResult: number; lastExitDate: string; shares: number }
export function planView(row: LatestRow, market: MarketInfo, inputs: PlanInputs, shares?: number): PlanView
export function rankPlans(rows: LatestRow[], market: MarketInfo, inputs: PlanInputs): PlanView[]
export function parNotice(market: MarketInfo): string | null      // null when the method beat par
export function averageNotice(avgR: number): string | null        // null from 0 upwards
```

- [x] **Step 1: Write the failing tests.** `resident` and `nri` are the first two cases of `fixtures/costs/cases.json`.

```ts
const plan = { limit: 1012.5, stop: 950, target: 1075, atr: 25, hold: 20 as const }
const limits = { account: 500000, maxLossPct: 1, maxPositionPct: 25, maxOpenTrades: 5 }
test('the three examples of the spec', () => {
  expect(positionSize(plan, allZero, limits, 500000, 8.832)).toMatchObject({ shares: 80, amount: 81000, lossAtStop: 5000, limitedBy: 'loss' })
  const r = positionSize(plan, resident, limits, 500000, 8.832)
  expect(r).toMatchObject({ shares: 77, chanceShares: 77, amount: 77962.5, limitedBy: 'loss' })
  expect(r.lossAtStop).toBeCloseTo(4996.238, 3)
  expect(positionSize(plan, nri, limits, 500000, 8.832)).toMatchObject({ shares: 68, amount: 68850 })
})
test('free cash changes the shares, not the chance', () => {
  expect(positionSize(plan, resident, limits, 40000, 8.832)).toMatchObject({ shares: 39, chanceShares: 77, limitedBy: 'cash' })
})
test('one share above a limit gives 0 shares, and the chance uses one', () => {
  const dear = { limit: 131300, stop: 124800, target: 137800, atr: 2600, hold: 20 as const }
  expect(positionSize(dear, resident, limits, 500000, 8.832)).toMatchObject({ shares: 0, chanceShares: 1, limitedBy: 'loss' })
  expect(positionSize({ ...dear, stop: 129000 }, resident, limits, 500000, 8.832)).toMatchObject({ shares: 0, limitedBy: 'position' })
})
```

  `planView.test.ts` uses the row `ALFA` of Task 5.7 written inline (`tick` 0.10, odds `{ target: 0.355, stop: 0.395, time: 0.25, avgR: 0.125, se: 0.006, timeQ }`, par `{ 0.33, 0.42, 0.25, avgR 0.086, se 0.004, same timeQ }`, resident costs, account 500,000):

```ts
expect(v.shares).toBe(77)
expect(v.costR).toBeCloseTo(0.04902, 5)
expect(v.chance.profit).toBeCloseTo(0.488497, 6)
expect(v.chance.par).toBeCloseTo(0.463497, 6)
expect(v.costs.total).toBeCloseTo(188.7286, 4)
expect(v.breakEven).toBeCloseTo(1015, 6)
expect(v.gainAtTarget).toBeCloseTo(4618.781, 3)
expect(v.averageResult).toBeCloseTo(292.5214, 4)      // avgR after costs × shares × 2 × ATR
expect(planView(alfa, market, inputs, 24).costR).toBeCloseTo(0.05782, 5)   // What-if: the given number counts
expect(rankPlans([beta, alfa], market, inputs).map((p) => p.row.symbol)).toEqual(['ALFA', 'BETA'])
expect(parNotice({ ...market, beatsPar: false })).toBe('These chances are close to par. Treat the order as a rough ranking.')
expect(parNotice({ ...market, beatsPar: true })).toBeNull()
expect(averageNotice(-0.0504)).toBe('At your costs, trades like this lose 0.05R on average.')
expect(averageNotice(0)).toBeNull()
```

- [x] **Step 2: Run** `npx vitest run src/domain/sizing.test.ts src/domain/planView.test.ts`. Expected: FAIL.
- [x] **Step 3: Implement.** `lossAtStop = shares × (limit − stop) + tradeCosts at sellPrice = stop`. Find the largest whole number that keeps rules 1 to 3 of the spec. The loss grows with the number of shares, so search by halving. `limitedBy` names the rule that stops one more share, in the order loss, position, cash. With a given `shares`, `planView` uses it for everything. Without it, `chanceShares` is used for `costR` and the chance, and `size.shares` (or `chanceShares` when that is 0) for amounts.
- [x] **Step 4: Run again.** Expected: PASS.
- [x] **Step 5: Commit** `feat(phase-5): work out shares and the full plan`

---

### Task 5.5: Market time

**Files:**
- Create: `src/domain/marketTime.ts`
- Test: `src/domain/marketTime.test.ts`

**Interfaces:**
- Consumes: `MarketInfo` fields `sessions`, `signalDate`, `provisionalFrom`; `formatDay`.
- Produces:

```ts
export function sessionTimes(date: string): { opens: number; closes: number }          // epoch ms: 09:15 and 15:30 at UTC+05:30
export function stockholmTime(ms: number): string                                      // '04:45'
export function lastFinishedSession(sessions: readonly string[], now: number): string | null
export function isStale(signalDate: string, sessions: readonly string[], now: number): boolean
export function staleText(signalDate: string): string
export function sessionAfter(sessions: readonly string[], date: string, count: number): string | null   // count 1 = next session
export function plannedDay(date: string, provisionalFrom?: string): string
```

- [ ] **Step 1: Write the failing test**

```ts
const sessions = ['2027-01-08', '2027-01-11', '2027-01-12', '2027-01-13']
const at = (iso: string) => Date.parse(iso)
expect(stockholmTime(sessionTimes('2027-01-12').opens)).toBe('04:45')
expect(stockholmTime(sessionTimes('2027-01-12').closes)).toBe('11:00')
expect(stockholmTime(sessionTimes('2027-07-12').opens)).toBe('05:45')
expect(stockholmTime(sessionTimes('2027-07-12').closes)).toBe('12:00')
expect(lastFinishedSession(sessions, at('2027-01-12T09:59:59Z'))).toBe('2027-01-11')
expect(lastFinishedSession(sessions, at('2027-01-12T10:00:00Z'))).toBe('2027-01-12')
expect(isStale('2027-01-11', sessions, at('2027-01-12T03:00:00Z'))).toBe(false)
expect(isStale('2027-01-11', sessions, at('2027-01-12T10:00:00Z'))).toBe(true)
expect(isStale('2027-01-11', sessions, at('2027-06-01T10:00:00Z'))).toBe(true)
expect(staleText('2026-12-22')).toBe('This list is from Tue 22 Dec. Prices have moved, so do not buy from it.')
expect(sessionAfter(sessions, '2027-01-08', 2)).toBe('2027-01-12')
expect(sessionAfter(sessions, '2027-01-13', 1)).toBeNull()
expect(plannedDay('2027-02-09')).toBe('Tue 9 Feb')
expect(plannedDay('2028-01-04', '2028-01-01')).toBe('Tue 4 Jan (holidays not confirmed)')
```

- [ ] **Step 2: Run** `npx vitest run src/domain/marketTime.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** India has no clock change, so use the fixed offset 5 h 30 min with `Date.UTC`. `stockholmTime` uses `Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Stockholm', … })`. No function reads the clock.
- [ ] **Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(phase-5): add market times`

---

### Task 5.6: Settings and watchlist on the device

**Files:**
- Modify: `src/domain/types.ts` (move `SettingValues` here, because `src/domain` may not import from `src/data`), `src/data/repositories/settings.ts`, `src/data/db.ts` (typed `watchlist` table), `src/data/backup/schema.ts` (accept the new settings)
- Create: `src/data/repositories/watchlist.ts`
- Test: `src/data/repositories/settings.test.ts`, `src/data/repositories/watchlist.test.ts`

**Interfaces:**
- Consumes: the database and the settings repository from Task 0.3. Their version stays 1.
- Produces: `SettingValues` as in the master plan, and:

```ts
export function getSetting<K extends keyof SettingValues>(key: K): Promise<SettingValues[K]>
export function setSetting<K extends keyof SettingValues>(key: K, value: SettingValues[K]): Promise<void>
export function completeOnboarding(v: Pick<SettingValues, 'costs' | 'account' | 'hold'>): Promise<void>   // one write, sets onboarded
export function accountInRupees(account: NonNullable<SettingValues['account']>, perSek: number): number
export function isWatched(symbol: string): Promise<boolean>
export function toggleWatched(symbol: string): Promise<boolean>        // the new state
export function watchedSymbols(): Promise<string[]>
```

- [ ] **Step 1: Write the failing tests:** an unwritten setting returns its default (`hold` 20, `limits` `{ maxLossPct: 1, maxPositionPct: 25, maxOpenTrades: 5 }`, `costs` null); `completeOnboarding` stores all four keys with one `updatedAt`; `accountInRupees({ amount: 60000, currency: 'SEK' }, 8.832)` is `529920`; toggling `ALFA` twice returns `true` then `false` and leaves the list empty; a backup made after `completeOnboarding` passes `parseBackup`.
- [ ] **Step 2: Run** `npx vitest run src/data/repositories`. Expected: FAIL.
- [ ] **Step 3: Implement.** In TypeScript the three limits are `number`, and the values in the master plan are the defaults. `limits` is stored whole. A watchlist row is `{ symbol, updatedAt }`. In the backup schema each setting has its own Zod shape, and an unknown key is refused.
- [ ] **Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(phase-5): store settings and the watchlist`

---

### Task 5.7: Example data for the screens

**Files:**
- Create: `scripts/make-example.ts`
- Modify: `fixtures/contract/latest.json`, `fixtures/contract/prices.json` (both written by the script), `package.json` (`"make-example": "node scripts/make-example.ts"`), `e2e/helpers.ts`, `e2e/unlock.spec.ts`
- Test: `scripts/make-example.test.ts`

**Interfaces:**
- Consumes: `LatestSchema`, `PricesSchema`, `npm run example`, and `unlock(page)` from Task 1.5.
- Produces: the data every later e2e spec relies on, and these helpers:

```ts
export const EXAMPLE_NOW = '2027-01-11T14:00:00+01:00'                  // Monday, after the list is published
export async function openApp(page: Page, options?: { now?: string; onboarded?: boolean }): Promise<void>
```

  `openApp` fixes the clock with `page.clock.setFixedTime` and unlocks with `above-par-example`. Task 5.8 adds first use.

- [ ] **Step 1: Write the failing test.** The script's output passes both schemas, is the same on every run, and has: `signalDate` `2027-01-11`; `entryDate` `2027-01-12`; `lastExitDate` `{ 5: '2027-01-18', 10: '2027-01-25', 20: '2027-02-09', 40: '2027-03-09', 60: '2027-04-09' }`; `perSek` 8.832; `beatsPar`, `checkedWithExchange` and `resultsChecked` true; `scanned` 12 and `failed` empty; 12 rows in the order `ALFA, BETA, GAMMA, DELTA, EPSILON, ZETA, ETA, THETA, IOTA, KAPPA, LAMBDA, MU`; and 250 bars for each.
- [ ] **Step 2: Implement the script.** `sessions` follow the real NSE calendar in `engine/data/holidays.json` (Task 2.3): 250 up to the signal date and 65 after it. Prices and names are invented. Bars come from a small seeded random walk that ends at `close`. Use the same odds for all five holding times. `par` for every holding time is the par of Task 5.4, and all rows use its `timeQ` and `time` 0.25. Row values:

| Row | Values |
| --- | --- |
| `ALFA` | "Alfa Industries", close 1000, atr 25, tick 0.1, plan 1012.5 / 950 / 1075, setups `['reclaim_ma20']`, odds as in Task 5.4, `prevOdds` the same with `target` 0.335 and `stop` 0.415, `resultsOn` `2027-01-13`, `bandPct` 20. No other row has `bandPct`. |
| `BETA` to `LAMBDA` | close 400, atr 10, tick 0.05, plan 405 / 380 / 430. `target` starts at 0.35 for `BETA` and falls by 0.005 per row, `stop` starts at 0.40 and rises by the same, `se` 0.015, `avgR` 0.086 |
| `LAMBDA` | as above, but `avgR` 0.01, so its average is negative after costs, and `oldSignalDate` `2027-01-07` |
| `MU` | close 130000, atr 2600, tick 5, plan 131300 / 124800 / 137800, `target` 0.30, `stop` 0.45, `se` 0.015, `avgR` 0.086 |

- [ ] **Step 3: Run** `npm run make-example && npm run check:data -- fixtures/contract && npx vitest run scripts`. Expected: PASS. Then run `npx playwright test e2e/unlock.spec.ts` and change its old values: "Prices from Mon 11 Jan" and "12 of 12 stocks".
- [ ] **Step 4: Commit** `feat(phase-5): add example data for the screens`

---

### Task 5.8: First use, and the cost and account pages

**Files:**
- Create: `src/features/settings/CostForm.tsx`, `CostsScreen.tsx`, `AccountForm.tsx`, `AccountScreen.tsx`; `src/features/onboarding/FirstUse.tsx`, `FirstUseGate.tsx`
- Modify: `src/app/routes.tsx` (these screens replace `ComingSoonScreen`), `e2e/helpers.ts` (`unlock` ends on Today or on first use. Unless `onboarded` is `false`, `openApp` completes first use with India's standard charges, every other cost 0, an account of ₹500,000 and 4 weeks), and the older specs that use `unlock(page)` to reach a screen: they now use `openApp(page)`
- Test: `e2e/first-use.spec.ts`

**Interfaces:**
- Consumes: Tasks 5.1, 5.2, 5.6.
- Produces: `<CostForm initial={CostDraft | null} submitLabel={string} onSubmit={(c: CostSettings) => Promise<void>} />`, used again in What-if and in Phase 6. `FirstUseGate` wraps all routes except `/more/data` and `/more/about`.

- [ ] **Step 1: Write the failing e2e spec** with `openApp(page, { onboarded: false })`:
  1. The heading is "What does your broker charge?". All 12 number fields and the currency choice are visible, and every number field is empty.
  2. "Continue" shows "Enter a number. Use 0 if your broker does not charge this." 12 times and stays on the page.
  3. "Fill in India's standard charges" fills Tax on the commission 18, buying 0.1187, selling 0.1037 and Fixed charge per sale 15.34, shows "Checked on 26 Dec 2026. You can change them.", and leaves `feePct` empty.
  4. "Set empty fields to 0" fills the rest and does not change 0.1187.
  5. Typing `0,25` in Commission and going on is accepted.
  6. Next heading: "How much money do you trade with?" with INR selected. `500 000` is accepted.
  7. Next heading: "How long do you want to hold?" with 1, 2, **4**, 8 and 12 weeks. "Done" opens Today.
  8. After a reload, Today opens directly. More → Costs shows 0.25, and changing it to 0 is kept.
- [ ] **Step 2: Run** `npx playwright test e2e/first-use.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Fields use `inputmode="decimal"` and `type="text"`, a visible label, and an error linked with `aria-describedby`. The first error receives focus. Under the form: "Income tax and yearly account fees are not included." and "Ask your broker for a signed DDPI, or your sell orders can be rejected." AccountForm also edits the three limits, with the spec's defaults filled in. Only the four India fields and the empty ones may be changed by the two buttons.
- [ ] **Step 4: Run** `npm run test:e2e`, all specs, because first use now comes before every screen. Expected: PASS.
- [ ] **Step 5: Commit** `feat(phase-5): ask for costs, account and holding time`

---

### Task 5.9: Today

**Files:**
- Create: `src/features/today/TodayScreen.tsx`, `MarketLine.tsx`, `HoldSwitch.tsx`, `StockList.tsx`, `StockListRow.tsx`, `usePlans.ts`, `src/features/stock/StockScreen.tsx` (name, chance with par, and Back. Task 5.10 completes it)
- Modify: `src/app/routes.tsx`, `src/app/AppShell.tsx` (list on the left, stock on the right from 1024 px, for `/`, `/watchlist` and `/stock/:symbol`)
- Test: `e2e/today.spec.ts`, `e2e/a11y.spec.ts`

**Interfaces:**
- Consumes: `rankPlans`, `parNotice`, `isStale`, `staleText`, the data client's `latest`, settings.
- Produces: `usePlans(): { status: 'loading' | 'ready' | 'error'; plans: PlanView[]; market: MarketInfo; stale: boolean }`, and `<StockList plans selected onOpen />` used by the Watchlist.

- [ ] **Step 1: Write the failing e2e spec**
  1. Today shows "Mon 11 Jan" and a market line with Nifty 50, "1 kr = ₹8.83", and the share of stocks above their 200-day average.
  2. Ten rows are listed. The first is ALFA with "49%" and "par is 46%". Every row that shows a chance also shows "par is".
  3. ALFA has the mark "Above par". BETA has not, because its range reaches below par.
  4. "Show all" lists 12 rows. MU shows "0 shares: one share is above your largest loss per trade".
  5. Searching `gam` or `Gamma` leaves only GAMMA, also outside the top 10. Searching `xyz` shows "No stock in the Nifty 500 matches “xyz”."
  6. Changing to 1 week keeps the choice after a reload.
  7. LAMBDA shows "From Thu 7 Jan".
  8. With `beatsPar` true, the sentence about chances close to par is not shown. The other case is in the unit test of Task 5.4.
  9. With the clock at `2027-01-12T12:00:00+01:00`, Today shows "This list is from Mon 11 Jan. Prices have moved, so do not buy from it."
  10. "No trade today" appears nowhere.
  11. Desktop only: `/` focuses search, arrow down and Enter open the second row in the right pane, and the list stays visible. On the iPhone project the row opens a full screen with a Back button.
- [ ] **Step 2: Run** `npx playwright test e2e/today.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Plans are recalculated in memory when a setting changes. `freeCash` is the whole account until Task 6.7. A row is a link with an accessible name such as "Alfa Industries, 49 percent, par is 46 percent". `/` is ignored while typing in a field. Show `parNotice(market)` above the list whenever it is not null. Task 6.6 tests it on the screen.
- [ ] **Step 4: Run at three projects,** with an axe scan of Today in `a11y.spec.ts`. Expected: PASS, 0 violations.
- [ ] **Step 5: Commit** `feat(phase-5): add the ranked list`

---

### Task 5.10: Stock

**Files:**
- Create: `src/features/stock/ChanceCard.tsx`, `OddsBar.tsx`, `PriceChart.tsx`, `chartScale.ts`, `PlanTab.tsx`
- Modify: `src/features/stock/StockScreen.tsx`
- Test: `src/features/stock/chartScale.test.ts`, `e2e/stock.spec.ts`

**Interfaces:**
- Consumes: `planView`, `prices`, `plannedDay`, `breakEven`.
- Produces: `StockScreen` with tabs Plan and What-if (Company and News come in Phase 7), and an empty slot under the plan for "I bought this" (Task 6.5).

- [ ] **Step 1: Write the failing unit test:** `chartScale({ values: [950, 1075, 1000], height: 200, pad: 8 })` maps 1,075 to y 8 and 950 to y 192, and returns a flat middle line at 100 when all values are equal.
- [ ] **Step 2: Write the failing e2e spec** for `/stock/ALFA`:
  1. "49%", "par is 46%" and "between 48% and 50%".
  2. A three-part bar with the texts "Target 36%", "Last day 25%", "Stop 40%" (whole percentages, so they may add up to 101).
  3. The plan in words: "Buy at ₹1,012.50 or less on Tue 12 Jan. Sell at ₹950.00 if it falls, at ₹1,075.00 if it rises, and otherwise on Tue 9 Feb."
  4. "77 shares", "₹77,963", and "A bad overnight gap can lose more than this."
  5. Costs: "To buy ₹93", "To sell ₹96", "₹189, or 21 kr", "Break-even ₹1,015.00", "If the target is reached +₹4,619, or 523 kr", "If the stop is reached −₹4,996, or 566 kr", "On average +₹293, or 33 kr (+0.08R)". "Custody" is shown only when it is above 0.
  6. `/stock/LAMBDA` shows "At your costs, trades like this lose 0.04R on average."
  7. `/stock/MU` shows "0 shares" and "One share is above your largest loss per trade. The chance and cost are for one share."
  8. The chart has an accessible name such as "Price of Alfa Industries, last 120 sessions", and lines named Highest price, Stop and Target.
  9. `/stock/NOPE` shows "NOPE is not in today's list."
  10. ALFA shows "Daily price limit 20%". BETA, without `bandPct`, shows "No fixed daily price limit".
- [ ] **Step 3: Run both.** Expected: FAIL.
- [ ] **Step 4: Implement.** The chart is hand-written SVG over the last 120 bars, with no inline style attribute (the CSP forbids it). The bar and chart never use colour alone: each part has its text. While `prices` loads, show the plan at once and a placeholder for the chart.
- [ ] **Step 5: Run at three projects,** plus axe on `/stock/ALFA`. Expected: PASS, 0 violations.
- [ ] **Step 6: Commit** `feat(phase-5): add the stock screen`

---

### Task 5.11: What-if

**Files:**
- Create: `src/features/stock/WhatIfTab.tsx`
- Test: `e2e/what-if.spec.ts`

**Interfaces:**
- Consumes: `planView(row, market, inputs, shares)`, `CostForm`.
- Produces: nothing for later tasks. Nothing on this tab is stored.

- [ ] **Step 1: Write the failing e2e spec** on `/stock/ALFA`, tab What-if:
  1. It starts with ₹77,963, 4 weeks and the saved costs, and shows the same chance and "Break-even ₹1,015.00" as the Plan tab. Changing to 1 week changes the last day from Tue 9 Feb to Mon 18 Jan.
  2. Amount `25 000` gives "24 shares, ₹24,300", cost "₹69", "49%" and "par is 46%".
  3. Opening "Costs" and setting Commission `0,5` and Highest commission `50` gives cost "₹187", "47%", "par is 45%" and "At your costs, trades like this lose 0.03R on average."
  4. Amount `500` shows "One share costs ₹1,012.50." and the figures for one share.
  5. Stop and target are shown as text, with "The stop and target are fixed, because the chances are only tested for this rule."
  6. "Start again" restores the plan. Leaving and returning also does. The saved costs are unchanged in More → Costs.
- [ ] **Step 2: Run** `npx playwright test e2e/what-if.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Shares are the whole number that fits the amount at the highest price. Show the break-even price, and rupees and kronor for the target, the stop and the average.
- [ ] **Step 4: Run at three projects.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(phase-5): add what-if`

---

### Task 5.12: Watchlist

**Files:**
- Create: `src/features/today/WatchButton.tsx`, `WatchlistTab.tsx`
- Modify: `TodayScreen.tsx`, `StockScreen.tsx`
- Test: `e2e/watchlist.spec.ts`

**Interfaces:**
- Consumes: Task 5.6, `StockList`, `prevOdds`.
- Produces: `<WatchButton symbol name />`.

- [ ] **Step 1: Write the failing e2e spec**
  1. `/watchlist` without stars shows "Star a stock to follow its chance here."
  2. Starring ALFA on its page changes the button's name from "Add Alfa Industries to the watchlist" to "Remove Alfa Industries from the watchlist". After a reload it is still starred.
  3. The Watchlist tab lists ALFA with "49%", "par is 46%" and "+2 points since the last list". The change uses today's costs for both days.
  4. A row without `prevOdds` shows no change.
  5. A starred symbol that is no longer in the list shows its symbol, "Not in today's list", and a Remove button.
- [ ] **Step 2: Run** `npx playwright test e2e/watchlist.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Read the watchlist with `useLiveQuery` through a repository function, not from the UI.
- [ ] **Step 4: Run at three projects.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(phase-5): add the watchlist`

---

## Acceptance

- [ ] Each cost field changes the result as in the two worked examples: `npx vitest run src/domain/costs.test.ts`
- [ ] An empty field is refused and 0 is accepted: `npx playwright test e2e/first-use.spec.ts`
- [ ] Changing a cost or the holding time updates every chance at once: change Commission from 0 to 0.5 in More → Costs, and check by eye that every row on Today changes without a reload
- [ ] No chance appears without par: `npx playwright test e2e/today.spec.ts e2e/stock.spec.ts e2e/watchlist.spec.ts`
- [ ] All flows pass at both sizes: `npm run test:e2e`, all three projects, 0 failures
- [ ] All flows pass offline: in `e2e/pwa.spec.ts`, after one online visit go offline, reload, and open Today, ALFA and What-if
- [ ] `npm run verify` passes and the bundle is under 250 KB
- [ ] With the real published data, Today opens in under 2 seconds on Kul's iPhone after the first visit

**Phase done:** update `docs/PROGRESS.md`, commit, ask Kul before pushing `main`, and stop. Ask Kul to enter the real broker charges on both devices and to say whether the list and the plan page read well before Phase 6 starts.
