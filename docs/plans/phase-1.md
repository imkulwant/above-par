# Phase 1: The lock and the pipeline

**Goal:** every trading day, GitHub fetches prices for 25 stocks, encrypts them and publishes them, and both devices unlock and show them. It also answers two open questions: do Yahoo and the NSE answer GitHub's servers, and when is the day's price final?

**Read first:** the master plan ("Encrypted files", "Data flow", "Review Focus" 2 and 4), and in the spec "Data", "Privacy and the lock" and "Data files (contract)".

**Before you start:** Phase 0 is accepted, and `https://imkulwant.github.io/above-par/` works.

**Order:** 1.1 to 1.6 stay on the Mac. 1.7 and 1.8 need Kul. 1.9 is done only if Yahoo refuses GitHub.

---

### Task 1.1: The contract and the example files

**Files:**
- Create: `src/domain/contract.ts`, `scripts/check-data.ts`, `fixtures/contract/{latest,prices,companies,record-2026-12,probe}.json`
- Modify: `package.json` (`"check:data": "node scripts/check-data.ts"`)
- Test: `src/domain/contract.test.ts`, `scripts/check-data.test.ts`

**Interfaces:** Produces every name in the master's "Contract types", and:

```ts
// The temporary file of this phase. Phase 4 removes it.
type Probe = { signalDate: string; rows: { symbol: string; close: number; nseClose: number | null }[];
  sources: { name: string; ok: boolean; status: number; seconds: number }[] }   // status 0 = no answer
export function schemaFor(name: string): z.ZodType | null           // 'latest', 'record-2026-12', …; null if unknown
// scripts/check-data.ts
export function checkFolder(dir: string): Promise<string[]>         // one line per problem, empty if all is well
```

- [x] **Step 1: Write the example files** with invented stocks, `signalDate` `2026-12-24` and `entryDate` `2026-12-28`. `lastExitDate` is `{ "5": "2027-01-01", "10": "2027-01-08", "20": "2027-01-22", "40": "2027-02-22", "60": "2027-03-24" }`. Rows of `latest`, from the spec's own examples:

| Symbol | close | atr | tick | limit | stop | target |
| --- | --- | --- | --- | --- | --- | --- |
| `ALFA` | 1234.5 | 31.37 | 0.1 | 1250.1 | 1171.8 | 1328.6 |
| `BETA` | 1000 | 25 | 0.05 | 1012.5 | 950 | 1075 |

  `prices` has five bars per stock, the last closing at the values above. `companies` has all 25 figures for `ALFA`, and one of each `missing` reason for `BETA`. `record-2026-12` has one plan of each status. `probe` has `ALFA` with equal closes and `BETA` with `nseClose: null`.
- [x] **Step 2: Write the failing tests**

```ts
// contract.test.ts imports the five files as JSON, such as: import latest from '../../fixtures/contract/latest.json'
const files = { latest, prices, companies, 'record-2026-12': record, probe }
test.each(Object.entries(files))('%s fits the contract', (name, json) => {
  expect(schemaFor(name)!.safeParse(json).error).toBeUndefined()
})
type Row = (typeof latest)['rows'][number]
test.each<[string, (row: Row) => void]>([
  ['odds that do not add up to 1', (row) => { row.odds['20'].target += 0.1 }],
  ['10 points in timeQ', (row) => { row.odds['20'].timeQ.pop() }],
  ['a price of 0', (row) => { row.close = 0 }],
])('refuses %s', (_, breakIt) => {
  const copy = structuredClone(latest); breakIt(copy.rows[0]!)
  expect(LatestSchema.safeParse(copy).success).toBe(false)
})
test('refuses a date that does not exist', () => {
  expect(ProbeSchema.safeParse({ ...probe, signalDate: '2026-02-30' }).success).toBe(false)
})
test('an unknown field does not break an installed app', () => {
  expect(LatestSchema.safeParse({ ...latest, later: 1 }).success).toBe(true)
})
test('unknown names have no schema', () => expect(schemaFor('notes')).toBeNull())
// check-data.test.ts: a copy of the folder with rows[0].colour added to latest.json
expect(await checkFolder(dir)).toEqual(['latest.json: unknown field rows.0.colour'])
```

- [x] **Step 3: Run** `npx vitest run src/domain scripts`. Expected: FAIL.
- [x] **Step 4: Implement.** Start with `z.config({ jitless: true })`. Use `z.object`, which ignores unknown fields, so new data never breaks an older installed app. `check-data.ts` reports unknown fields instead, by comparing the input with the parsed result, and exits with 1 on any problem. Odds must add up to 1 within 0.001.
- [x] **Step 5: Run again,** and `npm run check:data -- fixtures/contract`. Expected: PASS, then `5 files fit the contract`.
- [x] **Step 6: Commit** `feat(phase-1): add the data contract`

---

### Task 1.2: Encrypt and decrypt

**Files:**
- Create: `scripts/lib/crypto.mjs`, `scripts/lib/crypto.d.mts` (its types, for the tests), `scripts/seal.mjs`, `scripts/unseal.mjs`, `scripts/seal.d.mts`, `scripts/unseal.d.mts`, `fixtures/crypto/known.json`
- Modify: `package.json` (`"example": "rm -rf .data && ABOVE_PAR_PASSPHRASE=above-par-example node scripts/seal.mjs fixtures/contract .data"`)
- Test: `scripts/seal.test.ts`

**Interfaces:** Produces

```ts
// lib/crypto.mjs
export const ITERATIONS = 600_000
export function deriveKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey>
export function sealFile(key: CryptoKey, name: string, json: string): Promise<{ path: string; bytes: Uint8Array }>
export function openFile(key: CryptoKey, name: string, bytes: Uint8Array): Promise<string>
// seal.mjs, run as: node scripts/seal.mjs <rawDir> <outDir> [--new-passphrase]
export function sealFolder(o: { rawDir; outDir; passphrase: string; newPassphrase?: boolean; now?: Date }): Promise<{ changed: string[] }>
// unseal.mjs, run as: node scripts/unseal.mjs <dataDir> <rawDir>
export function unsealFolder(o: { dataDir; rawDir; passphrase: string }): Promise<{ files: string[] }>
```

- [x] **Step 1: Write `known.json`,** which pins the format for the scripts and, in Task 1.4, for the app. The bytes were made with Node 26 while writing this plan:

```json
{
  "passphrase": "above-par-example",
  "salt": "AQEBAQEBAQEBAQEBAQEBAQ==",
  "iterations": 600000,
  "name": "latest",
  "bytes": "AgICAgICAgICAgICWE07/05mk9mFbzQnGeXK+eUziGnywuvSzjcFEkiNoMaCL2SUHHh7PLKlDxCl7WA=",
  "json": "{\"ok\":true}"
}
```

- [x] **Step 2: Write the failing tests**

```ts
import known from '../fixtures/crypto/known.json' with { type: 'json' }
test('opens a known file, and only under its own name', async () => {
  const bytes = Buffer.from(known.bytes, 'base64')
  const key = await deriveKey(known.passphrase, Buffer.from(known.salt, 'base64'), known.iterations)
  expect(await openFile(key, 'latest', bytes)).toBe('{"ok":true}')
  await expect(openFile(key, 'prices', bytes)).rejects.toThrow()
})
```

  Then, with `sealFolder` on a temporary folder:
  1. The output holds only `manifest.json` and files matching `/^[a-z0-9-]+\.[0-9a-f]{16}\.bin$/`. The salt is 16 bytes.
  2. Sealing the same input again gives `{ changed: [] }` and a byte-identical `manifest.json`.
  3. Changing `prices.json` gives `{ changed: ['prices'] }`, keeps the salt and the other paths, and deletes the old `prices` file.
  4. A wrong passphrase rejects with `The passphrase does not open the published files. Use --new-passphrase to change it.` and changes nothing.
  5. `newPassphrase: true` gives a new salt and new paths, and the old passphrase no longer opens them.
  6. Without `record-2026-12.json` in the input it rejects with `record-2026-12 is published but missing here. Run unseal first.` Other missing names leave the manifest.
  7. `notes.json` in the input rejects with `Unknown data file: notes.json`. A passphrase under 16 characters rejects with `The passphrase needs at least 16 characters.`
  8. `unsealFolder` gives back the same JSON for every file. In a folder without a manifest it returns `{ files: [] }`.
- [x] **Step 3: Run** `npx vitest run scripts/seal.test.ts`. Expected: FAIL.
- [x] **Step 4: Implement** as in the master's "Encrypted files". Normalise the passphrase with `.normalize('NFC').trim()` on both sides. Write the new `.bin` files first, then the manifest through a temporary file and a rename, and delete old `.bin` files last. Never touch `.git`. Print names and sizes only.
- [x] **Step 5: Run again,** and `npm run example`. Expected: PASS, and `.data/` holds a manifest and 5 `.bin` files.
- [x] **Step 6: Commit** `feat(phase-1): encrypt the data files`

---

### Task 1.3: Serve the data and look for leaks

**Files:**
- Create: `scripts/copy-data.mjs`, `scripts/scan-leaks.mjs`, `scripts/scan-leaks.d.mts`
- Modify: `vite.config.ts`, `playwright.config.ts`, `package.json` (`verify` ends with `&& node scripts/scan-leaks.mjs dist --symbols fixtures/contract`)
- Test: `scripts/scan-leaks.test.ts`

**Interfaces:** Produces `findLeaks(files: { path: string; bytes: Uint8Array }[], symbols: string[]): string[]`, run as `node scripts/scan-leaks.mjs <folder> [--symbols <folder with readable JSON>]`. It exits with 1 if it finds anything.

- [x] **Step 1: Write the failing tests.** Clean input gives `[]`. The others give exactly:

| Input | Result |
| --- | --- |
| `data/probe.json` | `data/probe.json: only the manifest and encrypted files belong here` |
| `data/manifest.json` with a field `rows` | `data/manifest.json: unexpected field rows` |
| `data/latest.<16 hex>.bin` that starts with `{` or the gzip bytes `1f 8b` | `data/latest.<16 hex>.bin: not encrypted` |
| `assets/a.js` with `"avgR": 0.08` | `assets/a.js: readable data` |
| `assets/a.js` with `"ALFA","BETA"`, symbols `['ALFA','BETA']` | `assets/a.js: a list of stocks` |

- [x] **Step 2: Run,** see it fail, then implement. "Readable data" is a quoted key `symbol`, `signalDate`, `nseClose`, `avgR` or `timeQ` followed by a value. "A list of stocks" is two or more different symbols of at least three letters, each in quotes. A folder with `manifest.json` at its root is treated as `data/`. Skip `.git`.
- [x] **Step 3: Serve `.data/` in development.** Add a Vite plugin `serveData()` with `apply: 'serve'`, which answers `/data/<file>` from `.data/`, only for `manifest.json` and the `.bin` pattern, and 404 otherwise. `copy-data.mjs` copies `.data/` to `dist/data/`, and stops with "Run npm run example first." if there is none. The Playwright command becomes `npm run example && npm run build && node scripts/copy-data.mjs && node scripts/serve-pages.mjs`.
- [x] **Step 4: Set up the service worker** in `workbox`. The cache names start with `par-`, because all of Kul's apps share one origin. `escaped` is `base` with the RegExp characters escaped, as in `learn-swedish`:

```ts
globIgnores: ['icons/startup-*.png', 'data/**'],
clientsClaim: true,   // so the data of the very first visit is saved too. Updates still wait for a tap.
runtimeCaching: [
  { urlPattern: new RegExp(`${escaped}data/manifest\\.json$`), handler: 'NetworkFirst',
    options: { cacheName: 'par-manifest-v1', networkTimeoutSeconds: 5, fetchOptions: { cache: 'no-cache' }, cacheableResponse: { statuses: [200] } } },
  { urlPattern: new RegExp(`${escaped}data/[a-z0-9-]+\\.[0-9a-f]{16}\\.bin$`), handler: 'CacheFirst',
    options: { cacheName: 'par-data-v1', cacheableResponse: { statuses: [200] }, expiration: { maxEntries: 60, purgeOnQuotaError: true } } },
],
```

  `no-cache` matters: GitHub Pages lets browsers keep a file for 10 minutes.
- [x] **Step 5: Run** `npm run verify`, then `grep -c "par-data-v1" dist/sw.js`. Expected: PASS and `1`.
- [x] **Step 6: Commit** `feat(phase-1): serve encrypted data and scan for leaks`

---

### Task 1.4: The loader and the client

**Files:**
- Create: `src/data/dataFiles/{crypto,loader,client}.ts`, `src/data/repositories/keys.ts`
- Modify: `src/domain/types.ts`, `src/data/db.ts` (type the `keys` table)
- Test: `src/data/dataFiles/{crypto,client}.test.ts`

**Interfaces:** Produces

```ts
// types.ts
export interface DataKey { id: 'data'; key: CryptoKey; salt: string; iterations: number }
// keys.ts
export function getDataKey(): Promise<DataKey | null>; setDataKey(k: DataKey): Promise<void>; deleteDataKey(): Promise<void>
// crypto.ts
export function deriveKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey>   // not extractable
export function openFile(key: CryptoKey, name: DataFileName, bytes: Uint8Array): Promise<unknown>
// loader.ts: fetching, the retry and the saved paths, without keys. Saved paths: localStorage 'par.dataPaths', { [name]: { path, generatedAt } }
// client.ts
export type FileResult<T> =
  | { status: 'ready'; value: T; generatedAt: string; saved: boolean }   // saved: the newest file could not be fetched
  | { status: 'locked'; reason: 'no_key' | 'passphrase_changed' }
  | { status: 'missing' } | { status: 'offline' } | { status: 'error'; message: string }
export interface DataClient {
  unlock(passphrase: string): Promise<'ok' | 'wrong' | 'offline' | 'no_data'>
  lock(): Promise<void>
  access(): Promise<'open' | 'no_key' | 'passphrase_changed'>
  refresh(): Promise<boolean>                                            // fetches the manifest; true if it changed
  latest(): Promise<FileResult<Latest>>; prices(): …; companies(): …; record(month: string): …; probe(): …
}
export function createDataClient(env: { fetch: typeof fetch; base: string; storage: Storage }): DataClient
export const dataClient: DataClient
```

- [x] **Step 1: Write the failing tests.** `crypto.test.ts` opens `fixtures/crypto/known.json` from Task 1.2 and gets `{ ok: true }`, and `deriveKey(…).extractable` is `false`. `client.test.ts` uses a fake site that maps a path to bytes, 404 or "down" and records every request. The files are sealed with `scripts/lib/crypto.mjs`. `P1` and `P2` are two paths of `latest`.
  1. `unlock('wrong-passphrase-here')` is `'wrong'` and stores no key. The right one is `'ok'`, and `latest()` is ready with `rows[0].symbol` `ALFA` and `saved: false`.
  2. No manifest gives `'no_data'`. A dead network gives `'offline'`.
  3. **The site was updated while the app was open.** The client knows manifest 1, and the site now has manifest 2 and answers 404 for `P1`. `latest()` returns the content of `P2` with `saved: false`, and the requests are exactly `[P1, 'manifest.json', P2]`.
  4. **The update is broken.** `P1` was opened before. The manifest now names `P2`, which answers 404 both times. `latest()` returns the content of `P1` with `saved: true` and the `generatedAt` of manifest 1. `P2` was requested exactly twice.
  5. **The passphrase was changed.** The manifest has a new salt. `access()` is `'passphrase_changed'` and `latest()` is `{ status: 'locked', reason: 'passphrase_changed' }`. After `unlock(newPassphrase)` it is ready. A row in `trades` and one in `settings` are the same before and after.
  6. With the network down and a saved path that still answers, `latest()` is ready with `saved: true`. With nothing saved, it is `offline`.
  7. A file without `rows` gives the error "The data has an unexpected form. Update the app." A name that is not in the manifest gives `missing`.
  8. `lock()` removes the key and `par.dataPaths`. `access()` is then `'no_key'`, and trades are untouched.
  9. A `.bin` file with one byte changed gives `error`, never a value.
- [x] **Step 2: Run** `npx vitest run src/data/dataFiles`. Expected: FAIL.
- [x] **Step 3: Implement.** The manifest is fetched with `{ cache: 'no-cache' }` and kept in memory. Check `response.ok`, because Pages answers a missing file with an HTML page. `unlock` tests the passphrase on `latest`, or on `probe` if there is no `latest`. A different salt or number of rounds than the stored key means the passphrase was changed. Save a path only after its file was decrypted and passed Zod.
- [x] **Step 4: Run again,** then `npm run verify`. Expected: PASS.
- [x] **Step 5: Commit** `feat(phase-1): load and unlock the data on the device`

---

### Task 1.5: Unlock, lock and data status

**Files:**
- Create: `src/features/unlock/{UnlockGate,UnlockScreen}.tsx`, `src/features/more/{DataStatus,LockSection}.tsx`
- Modify: `src/app/routes.tsx`, `src/features/more/DataScreen.tsx`, `e2e/helpers.ts` and the specs that open the first screen
- Test: `e2e/unlock.spec.ts`

**Interfaces:** Produces `UnlockGate`, a layout route around Today, Trades, Portfolio and Record. `/more` and its pages stay outside it, so backup and settings work while locked. In `e2e/helpers.ts`: `export async function unlock(page: Page, passphrase = 'above-par-example'): Promise<void>`, which ends on Today.

- [x] **Step 1: Write the failing e2e spec,** at three projects:
  1. The first visit shows the heading "Unlock Above Par", a field "Passphrase" and the text "You enter it once on this device."
  2. A wrong passphrase shows "This passphrase does not open the data. Check it and try again." and keeps the field filled.
  3. The right one opens Today. After a reload, Today opens directly.
  4. More → Data shows "Prices from Thu 24 Dec", a table with ALFA `1,234.50` and `1,234.50`, BETA `1,000.00` and "not checked", and each source with "answered" or "no answer".
  5. After unlocking, reloading and going offline, another reload still shows ALFA there.
  6. "Lock this device" asks "Lock this device? Your trades and settings stay." and returns to the unlock screen. `more/data` still opens and still offers a backup.
  7. The unlock screen and the data page have 0 axe violations in Night and Day.
- [x] **Step 2: Run** `npx playwright test e2e/unlock.spec.ts`. Expected: FAIL.
- [x] **Step 3: Implement.** The field has `type="password"`, `autocomplete="current-password"` and a "Show" switch. Other texts: "The passphrase was changed. Enter the new one. Your trades and settings are still here."; "No connection. Connect once to unlock this device."; "No data has been published yet."; and for `saved: true`, "The newest data could not be loaded. This is the last saved copy." A button "Check for new data" calls `refresh()`.
- [x] **Step 4: Run** `npm run test:e2e`. Expected: PASS at three projects.
- [x] **Step 5: Commit** `feat(phase-1): add the unlock screen and the data status`

---

### Task 1.6: The small nightly job

**Files:**
- Create: `engine/swing/{http,prices,scan}.py`, `engine/tests/fixtures/{chart_alfa.json,nse_day.csv}`
- Modify: `package.json` (`"scan": "PYTHONPATH=engine python3 -m swing.scan --raw .data-raw && node scripts/check-data.ts .data-raw && node --env-file-if-exists=.env scripts/seal.mjs .data-raw .data"`)
- Test: `engine/tests/test_{http,prices,scan}.py`

**Interfaces:** Produces the following. Phase 2 extends `prices.py`, and Phase 4 replaces `scan.py`.

```python
# http.py
UA = 'Mozilla/5.0'; PAUSE = 0.5; BACKOFF = 5.0
class SourceError(Exception): status: int                      # 0 = no answer
def get(url: str, timeout: float = 20) -> bytes                # one at a time, PAUSE between requests, one retry after 429, 5xx or no answer
# prices.py
def chart_url(symbol: str, range_: str = '2y') -> str          # adds .NS unless the symbol starts with ^ or ends with =X
def parse_chart(body: bytes) -> list[Bar]                      # Yahoo's quote values. Leaves out empty bars, and bars with volume 0 and four equal prices.
def nse_url(day: str) -> str
def parse_nse(body: bytes) -> dict[str, Bar]                   # the zip file, series EQ only
# scan.py
def signal_day(last_dates: Sequence[str]) -> str               # the most common date
def run(raw: Path, now: datetime, get: Callable[[str], bytes]) -> int
```

- [x] **Step 1: Write the failing tests,** with `sleep` and the network replaced:

```python
self.assertEqual(nse_url('2026-12-24'), 'https://nsearchives.nseindia.com/content/cm/BhavCopy_NSE_CM_0_0_0_20261224_F_0000.csv.zip')
self.assertEqual(chart_url('M&M'), 'https://query2.finance.yahoo.com/v8/finance/chart/M%26M.NS?range=2y&interval=1d&events=div%7Csplit')
self.assertNotIn('.NS', chart_url('SEKINR=X'))
# chart_alfa.json: timestamps 1797911100, 1797997500, 1798083900 (09:15 in India on 22, 23 and 24 Dec 2026), gmtoffset 19800, the second bar false
self.assertEqual([b.date for b in parse_chart(body)], ['2026-12-22', '2026-12-24'])
self.assertEqual(signal_day(['2026-12-24', '2026-12-23', '2026-12-24']), '2026-12-24')
```

  `get`: 429 then 200 returns the body after one sleep of 5.0. Two 503s raise `SourceError` with `status` 503. A 404 is not tried again. `run`, with 25 invented symbols:
  1. At `2026-12-24T17:17+05:30` it writes `probe.json` with 25 rows and returns 0.
  2. At 15:00 the unfinished bar of that day is ignored, and the signal day is `2026-12-23`. The limit is 16:00.
  3. The second run of the day leaves `probe.json` byte-identical and prints `already published: 2026-12-24` and `prices changed since then: 0 of 25`.
  4. With the NSE down, every `nseClose` is null and it returns 0.
  5. With 8 of 25 stocks missing it returns 1 and writes nothing. With 7 it publishes.
  6. The output contains no symbol and no price.
- [x] **Step 2: Run** `npm run test:engine`. Expected: FAIL.
- [x] **Step 3: Implement.** Copy the host order of `yahoo_get` from `../day-trader-skill/trader-scanner/scan.py` (query2, then query1) and name the source in the header. The 25 symbols are a constant `PROBE` in `scan.py`, because a fixed list of large companies says nothing about chances: RELIANCE, TCS, HDFCBANK, ICICIBANK, INFY, SBIN, BHARTIARTL, ITC, LT, HINDUNILVR, KOTAKBANK, AXISBANK, BAJFINANCE, MARUTI, ASIANPAINT, SUNPHARMA, TITAN, ULTRACEMCO, NESTLEIND, WIPRO, NTPC, POWERGRID, ONGC, TATASTEEL, HCLTECH. Also request each other source once and record only whether it answered:

| Name in `sources` | Address |
| --- | --- |
| `yahoo_prices` | the 25 charts |
| `yahoo_fx` | the chart of `SEKINR=X` |
| `yahoo_companies` | `https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/TCS.NS?symbol=TCS.NS&type=annualNetIncome&period1=1262304000&period2=<now>` |
| `nse_prices` | `nse_url(signal_day)` |
| `nse_index` | `https://www.niftyindices.com/IndexConstituent/ind_nifty500list.csv` |
| `nse_results` | `https://www.nseindia.com/api/event-calendar`. On 26 Dec 2026 it redirected to `www.nseindia.in`, so follow redirects. |

  Print one line per source with its status and seconds, then the time of Yahoo's last trade (`meta.regularMarketTime`) and the time of reading, both in Indian time, then `NSE check: 25 of 25 within 0.5%`.
- [x] **Step 4: Run the tests** (PASS), then `rm -rf .data && npm run scan` once with a passphrase of your own in `.env`. `.data/` still holds the example files under another passphrase, and `seal.mjs` refuses to mix them. `npm run example` brings them back. Expected: 25 rows, and `NSE check: 25 of 25 within 0.5%`.
- [x] **Step 5: Commit** `feat(phase-1): fetch 25 stocks and measure the sources`

---

### Task 1.7: The workflows

**Files:** Create `.github/workflows/deploy.yml` and `nightly.yml`. Modify `verify.yml`.

Facts checked on 26 Dec 2026 in GitHub's documentation: [schedules accept `timezone`, may be delayed or dropped, and stop after 60 days without activity in a public repository](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule); [a workflow is re-enabled through the API](https://docs.github.com/en/rest/actions/workflows#enable-a-workflow), which needs `actions: write`; [a push with the workflow's own token starts no other workflow](https://docs.github.com/en/actions/concepts/security/github_token). That is why both workflows call `deploy.yml`.

- [x] **Step 1: Write `deploy.yml`** (with `ref: master`, see `docs/DECISIONS.md`, row 5)

```yaml
name: deploy
on:
  workflow_call:
  workflow_dispatch:
permissions:
  contents: read
  pages: write
  id-token: write
jobs:
  deploy:
    runs-on: ubuntu-latest
    concurrency: { group: pages, cancel-in-progress: false }
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - uses: actions/checkout@v7
        with: { ref: main }
      - uses: actions/setup-node@v7
        with: { node-version: 26, cache: npm }
      - run: npm ci
      - run: npm run build
      - uses: actions/checkout@v7
        with: { ref: data, path: dist/data }
      - run: rm -rf dist/data/.git && node scripts/scan-leaks.mjs dist
      - uses: actions/upload-pages-artifact@v5
        with: { path: dist }
      - id: deployment
        uses: actions/deploy-pages@v5
```

- [x] **Step 2: Change `verify.yml`.** Remove the upload step. The `deploy` job keeps `needs: verify`, its `if` and its permissions, gets `contents: read`, and its body becomes `uses: ./.github/workflows/deploy.yml`.
- [x] **Step 3: Write `nightly.yml`.** It runs every day, because some full sessions are on a weekend. On a day without a session it finds nothing new.

```yaml
name: nightly
on:
  schedule:
    - cron: '17 17 * * *'
      timezone: 'Asia/Kolkata'
    - cron: '17 20 * * *'
      timezone: 'Asia/Kolkata'
  workflow_dispatch:
concurrency: { group: nightly, cancel-in-progress: false }
jobs:
  scan:
    runs-on: ubuntu-latest
    timeout-minutes: 30
    permissions: { contents: write, actions: write }
    outputs: { deploy: '${{ steps.publish.outputs.deploy }}' }
    steps:
      - uses: actions/checkout@v7
      - uses: actions/checkout@v7
        with: { ref: data, path: .data }
      - uses: actions/setup-node@v7
        with: { node-version: 26, cache: npm }
      - uses: actions/setup-python@v7
        with: { python-version: '3.13' }
      - run: npm ci
      - name: Keep the schedule alive
        run: gh api -X PUT "repos/$GITHUB_REPOSITORY/actions/workflows/nightly.yml/enable"
        env: { GH_TOKEN: '${{ github.token }}' }
      - run: node scripts/unseal.mjs .data .data-raw
        env: { ABOVE_PAR_PASSPHRASE: '${{ secrets.ABOVE_PAR_PASSPHRASE }}' }
      - run: PYTHONPATH=engine python3 -m swing.scan --raw .data-raw
      - run: npm run check:data -- .data-raw
      - run: node scripts/seal.mjs .data-raw .data
        env: { ABOVE_PAR_PASSPHRASE: '${{ secrets.ABOVE_PAR_PASSPHRASE }}' }
      - run: node scripts/scan-leaks.mjs .data --symbols .data-raw
      - id: publish
        working-directory: .data
        run: |
          git add -A
          if ! git diff --cached --quiet; then
            git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
              commit -q -m "data: $(date -u +%F)"
            git push -q origin HEAD:data
          fi
          live="https://${GITHUB_REPOSITORY_OWNER}.github.io/above-par/data/manifest.json"
          if curl -fsS --max-time 20 "$live" | cmp -s - manifest.json; then deploy=false; else deploy=true; fi
          echo "deploy=$deploy" >> "$GITHUB_OUTPUT"
  deploy:
    needs: scan
    if: needs.scan.outputs.deploy == 'true'
    permissions: { contents: read, pages: write, id-token: write }
    uses: ./.github/workflows/deploy.yml
```

  Only the two steps that need the passphrase receive it, so no install script or action can read it. Comparing with the live manifest means that the second run also repairs a deploy that failed.
- [x] **Step 4: Check the files** with `npx prettier --check .github/workflows/*.yml`. Expected: `All matched files use Prettier code style!`
- [x] **Step 5: Commit** `ci(phase-1): publish encrypted data every trading day`. Do not push yet: `deploy.yml` needs the `data` branch.

---

### Task 1.8: Turn it on and watch three sessions

- [x] **Step 1: [HUMAN] Create the passphrase,** in Kul's own Terminal window and never in the chat. This copies it without showing it:

```bash
openssl rand -hex 16 | tr -d '\n' | pbcopy
```

  Paste it into the Passwords app as "Above Par", so that both devices have it. Then on github.com: the repository, Settings, Secrets and variables, Actions, New repository secret. Name `ABOVE_PAR_PASSPHRASE`, paste, Add secret.
- [x] **Step 2: [HUMAN] Create the empty `data` branch and push:**

```bash
git push origin "$(git commit-tree "$(git mktree </dev/null)" -m 'chore: start the data branch'):refs/heads/data"
git push
```

- [x] **Step 3: Start the first run** once Kul agrees: `gh workflow run nightly.yml && sleep 5 && gh run watch "$(gh run list --workflow nightly.yml --limit 1 --json databaseId --jq '.[0].databaseId')" --exit-status`. Expected: success, and `gh api "repos/imkulwant/above-par/contents/manifest.json?ref=data" --jq .name` prints `manifest.json`.
- [x] **Step 4: [HUMAN] Unlock both devices,** and open More → Data.
- [x] **Step 5: Watch three sessions in a row.** On one of them, also start a run at about 16:45 Indian time, to see whether prices still change before 17:17. Read the logs with `gh run view <id> --log`.
  Done for 28, 29 and 30 Dec 2026, with the extra run at 16:42 on 30 Dec. The log has only a summary line, so whether prices changed was measured from the Mac, at 16:43 and 17:14.
- [x] **Step 6: Record the outcome in `docs/DECISIONS.md`:** for each source, whether it answered GitHub, when the day's price was there, and whether it changed later. If only the NSE refuses, publishing goes on without the check, and "not checked" is normal. If Yahoo refuses on all three days, do Task 1.9.
- [x] **Step 7: Add "Change the passphrase" to `README.md`:** on the Mac, check out `data` into `.publish/`, run `unseal` with the old passphrase and `seal --new-passphrase` with the new one, push, then change the secret at once. Read each passphrase with `read -rs ABOVE_PAR_PASSPHRASE && export ABOVE_PAR_PASSPHRASE`, and never type one into a command, because the shell keeps its history.
- [x] **Step 8: Commit** `docs(phase-1): record how the sources behave`

---

### Task 1.9: Only if Yahoo refuses GitHub: scan on the Mac

**Files:** Create `scripts/publish-local.sh`, `scripts/com.above-par.nightly.plist`. Modify `nightly.yml` (remove `schedule`).

- [ ] **Step 1: Write the script** with `set -euo pipefail`: fetch `data` into a git worktree at `.publish/`, then the same steps as `nightly.yml` from `unseal` to the push, with `.publish` in place of `.data`, then `gh workflow run deploy.yml --ref main` if something was pushed. The passphrase comes from the keychain: `security find-generic-password -s above-par -w`. Never print it.
- [ ] **Step 2: Write the plist** with `StartCalendarInterval` at 13:50 and 16:50 Stockholm time, which is after 17:17 in India all year. launchd starts a missed run when the Mac wakes.
- [ ] **Step 3: [HUMAN]** Save the passphrase with `security add-generic-password -s above-par -a above-par -w`, which asks for it. Copy the plist to `~/Library/LaunchAgents/` and run `launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.above-par.nightly.plist`.
- [ ] **Step 4: Repeat Task 1.8, Step 5,** and commit `feat(phase-1): publish from the Mac`.

---

## Acceptance

- [ ] Three sessions in a row published by themselves: `gh run list --workflow nightly.yml --limit 10` shows them with the event `schedule`, and `gh api "repos/imkulwant/above-par/commits?sha=data" --jq '.[].commit.message'` shows one `data:` line for each.
- [ ] The second run of a day changed nothing: its log says `already published`.
- [ ] [HUMAN] The Mac and the iPhone unlock, and show 25 stocks, also in airplane mode.
- [ ] The prices match the NSE's file: the logs say `NSE check: 25 of 25 within 0.5%`, or `DECISIONS.md` says that the NSE refuses GitHub.
- [ ] No readable data in the `data` branch: `git fetch origin data && rm -rf .publish && mkdir .publish && git archive origin/data | tar -x -C .publish && node scripts/scan-leaks.mjs .publish --symbols .data-raw` exits with 0. The site is scanned by the same script in every deploy.
- [ ] Review Focus 2 and 4: `npx vitest run src/data/dataFiles` passes.
- [ ] `npm run verify` and `npm run test:e2e` pass.
- [ ] **Phase done:** update `docs/PROGRESS.md`, commit `docs(phase-1): record the result`, stop, and ask Kul for the go-ahead.
