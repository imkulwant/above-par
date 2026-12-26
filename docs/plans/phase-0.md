# Phase 0: An installable app on both devices

**Goal:** an empty Above Par that installs on the Mac and the iPhone, opens offline, and has five placeholder screens, a sidebar and a tab bar.

**Read first:** the master plan, and in the spec "Screens", "Technology and repository" and "Working rules".

**Before you start:** `~/garage/learn-swedish` is on this Mac and is read only. Node 26, Python 3.13 and `gh` are installed. `above-par` holds only `docs/`.

**Copying:** "copy" means from `../learn-swedish`, with the same path, changing only what the task says. Never copy `content/`, `public/audio/`, `src/domain/content/` or a feature that is not named here.

**Every old identifier and its new value**

| File | Old | New |
| --- | --- | --- |
| `package.json` | `learn-swedish` | `above-par` |
| `vite.config.ts`, `playwright.config.ts`, `scripts/serve-pages.mjs`, `e2e/*` | `/learn-swedish/` | `/above-par/` |
| `vite.config.ts` manifest `name`, `short_name` | `SFI Prep` | `Above Par` |
| `index.html` `apple-mobile-web-app-title`, `<title>` | `SFI Prep` | `Above Par` |
| `src/data/db.ts` `DB_NAME`, class | `learn-swedish`, `SfiDb` | `above-par`, `AboveParDb` |
| `src/platform/dataMarker.ts` `HAD_DATA_KEY` | `sfi.hadData` | `par.hadData` |
| `src/platform/theme.ts` `THEME_KEY` | `sfi.theme` | `par.theme` |
| `src/platform/storageFailure.ts` `STORAGE_FAILURE_EVENT` | `sfi-storage-failure` | `par-storage-failure` |
| `src/data/backup/schema.ts` `BACKUP_FORMAT`, version | `sfi-prep-backup`, 4 | `above-par-backup`, 1 |
| `src/data/backup/export.ts` file name | `sfi-prep-<date>.json` | `above-par-<date>.json` |

---

### Task 0.1: Repository and configuration

**Files:**
- Create: `.gitignore`, `package.json`, `src/main.tsx`, `docs/DECISIONS.md`, `docs/PROGRESS.md`, `README.md`
- Copy: `vite.config.ts`, `csp.ts`, `eslint.config.js`, `vitest.config.ts`, `tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json`, `.prettierrc.json`, `.prettierignore`, `index.html`, `src/styles/{global,tokens}.css`, `src/test/setup.ts`, `scripts/{check-bundle-size,serve-pages}.mjs`
- Test: `src/app/csp.test.ts` (copy)

**Interfaces:** Produces `CONTENT_SECURITY_POLICY` in `csp.ts`, and the npm scripts below.

- [x] **[HUMAN] Before the first commit,** Kul reads `docs/PLAN.md` and `docs/plans/`, removes anything private, and says "go". Everything committed from here on becomes public in Task 0.7, with its history.
- [x] **Step 1: Start the repository.** The commit name and email become public, so use the GitHub name and GitHub's private address.

```bash
cd ~/garage/above-par
git init -b main
git config user.name imkulwant
git config user.email "$(gh api user --jq '"\(.id)+\(.login)@users.noreply.github.com"')"
```

  Expected: `git config user.email` ends with `@users.noreply.github.com`.
- [x] **Step 2: Write `.gitignore`:** `node_modules/`, `dist/`, `dev-dist/`, `coverage/`, `playwright-report/`, `test-results/`, `.DS_Store`, `*.local`, `.env`, `.env.*`, `__pycache__/`, `.data-raw/`, `.data/`, `.publish/`, `.research/`, `engine/.venv/`.
- [x] **Step 3: Write `package.json`** with `"private": true`, `"version": "0.1.0"`, `"type": "module"`, the dependencies of `learn-swedish` without `ts-fsrs` and `yaml`, and these scripts:

| Script | Value | From task |
| --- | --- | --- |
| `dev`, `lint`, `typecheck`, `test`, `test:e2e`, `icons`, `format`, `format:check` | as in `learn-swedish` | 0.1 |
| `build` | `tsc -b && vite build` | 0.1 |
| `verify` | `npm run lint && npm run typecheck && npm run test && npm run build && node scripts/check-bundle-size.mjs` | 0.1, extended in 0.2 and 1.3 |
| `test:engine` | `PYTHONPATH=engine python3 -m unittest discover -s engine/tests -t engine` | 0.2 |
| `check:data`, `example`, `scan` | see Phase 1 | 1.1, 1.2, 1.6 |

- [x] **Step 4: Copy the files and change them:**
  - `vite.config.ts`: the identifiers above. Delete the whole `runtimeCaching` block and its comment. Reword the comment on `registerType` to "a release can never swap code while a trade is being entered".
  - `csp.ts`: `media-src 'self' blob:` becomes `media-src 'self'`, and its comment goes.
  - `csp.test.ts`: add `'media-src'` to the list in the first test. Delete the test about blob recordings and the line `if (name === 'media-src') continue`.
  - `vitest.config.ts` and `tsconfig.node.json`: delete the `content/**` entries.
  - `tokens.css`: delete the ten `--color-heat-*` lines and their comments. Night: `--color-accent: #6cc4ff`, `--color-accent-strong: #4fb0f0`, `--color-on-accent: #06223a`, `--color-accent-fg: #6cc4ff`. Day: `--color-accent-fg: #0b5a94`. Replace "yellow" by "blue" in the comments. All text pairs are above 5.3:1.
  - `eslint.config.js`: keep the three layer rules. In the `src/domain` rule also forbid the clock and the browser: `no-restricted-properties` for `Date.now`, `no-restricted-syntax` for `NewExpression[callee.name='Date'][arguments.length=0]`, and `no-restricted-globals` for `fetch`, `window`, `document`, `localStorage` and `indexedDB`. Tests in `src/domain` are exempt from the clock rule.
  - `src/main.tsx`: render `<h1>Above Par</h1>` for now.
- [x] **Step 5: Install and test**

```bash
npm install && npm run verify
printf "import 'react'\n" | npx eslint --stdin --stdin-filename src/domain/probe.ts
printf "import 'dexie'\n" | npx eslint --stdin --stdin-filename src/features/probe.ts
```

  Expected: `verify` passes. The other two each fail with one error: "src/domain must stay pure: no React or Dexie imports." and "UI code must access data through src/data/repositories, never Dexie or db directly."
- [x] **Step 6: Write the documents.** `docs/DECISIONS.md` has the table `| # | Date | Decision | Reason |` with four rows: names on the shared origin; code copied, not shared, from `learn-swedish`; blue accent instead of yellow, because green and red will mean profit and loss; the noreply commit address. `docs/PROGRESS.md` has "Current state" (phase and next task) and "Known issues and open items". `README.md` says what the app is, lists the commands, and states "Not investment advice".
- [ ] **Step 7: Commit** `feat(phase-0): set up the repository`

---

### Task 0.2: The Python engine layout

**Files:**
- Create: `engine/swing/__init__.py`, `engine/swing/types.py`, `engine/tests/__init__.py`, `engine/THIRD_PARTY.md`
- Modify: `package.json`
- Test: `engine/tests/test_types.py`

**Interfaces:** Produces `Bar`, `Plan` and `Outcome` exactly as in the master plan's "Trade rule".

- [x] **Step 1: Write the failing test**

```python
import unittest
from swing.types import Bar, Plan, Outcome

class TypesTest(unittest.TestCase):
    def test_field_order_is_the_order_of_the_data_files(self):
        self.assertEqual(Bar._fields, ('date', 'open', 'high', 'low', 'close', 'volume'))
        self.assertEqual(Plan._fields, ('limit', 'stop', 'target', 'atr', 'hold'))
        self.assertEqual(Outcome._fields, ('status', 'fill', 'exit', 'exit_date', 'reason', 'r', 'session'))
```

- [x] **Step 2: Add `test:engine`** to `package.json`, and `npm run test:engine` to `verify` after `npm run test`. Run it. Expected: FAIL with `ModuleNotFoundError: No module named 'swing.types'`.
- [x] **Step 3: Write `types.py`** with the three `NamedTuple`s, and `THIRD_PARTY.md` with the text of `../day-trader-skill/LICENSE`, the project's address, commit `3d0f4ef`, and the line "Functions copied from it name their source file in the module header."
- [x] **Step 4: Run `npm run verify`.** Expected: PASS, including `Ran 1 test`.
- [x] **Step 5: Commit** `feat(phase-0): add the engine layout`

---

### Task 0.3: Device storage, platform and backup

**Files:**
- Copy: `src/platform/{storage,storageFailure,share,updates,dataMarker,theme}.ts` with their tests, `src/domain/dates.ts` and `format.ts` with their tests, `src/data/repositories/{database,settings}.ts`, `src/data/backup/{schema,export,import}.ts`, `src/test/db.ts`
- Create: `src/domain/types.ts`, `src/data/db.ts`
- Test: `src/data/backup/backup.test.ts`, `src/data/repositories/database.test.ts`

**Interfaces:** Produces

```ts
// domain/types.ts
export type Id = string; export type EpochMs = number; export type LocalDate = string
export interface Setting { key: string; value: unknown; updatedAt: EpochMs }
// domain/dates.ts, week functions removed
export function toLocalDate(ms: EpochMs): LocalDate; isLocalDate; addDays; daysBetween
// repositories
export function openDatabase(): Promise<void>
export function hasUserData(): Promise<boolean>      // a row in trades, holdings or watchlist, or onboarded is true
export interface SettingValues { onboarded: boolean; lastBackupAt: EpochMs | null }   // Phase 5 adds the rest
// backup, schema version 1
export interface BackupData { settings: Setting[] }  // Phase 6 adds trades, holdings and watchlist
export interface BackupSummary { settings: number; exportedAt: number; appVersion: string }
```

- [x] **Step 1: Write the failing tests**

```ts
const NOW = Date.UTC(2026, 11, 26, 12)
test('names and builds a backup', async () => {
  expect(backupFileName(NOW)).toBe('above-par-2026-12-26.json')
  expect(await buildBackup('0.1.0', NOW)).toEqual({
    format: 'above-par-backup', schemaVersion: 1, exportedAt: NOW, appVersion: '0.1.0',
    data: { settings: [{ key: 'lastBackupAt', value: NOW, updatedAt: NOW }] },
  })
})
test('the data key never enters a backup', async () => {
  await db.table('keys').put({ id: 'data', salt: 'c2FsdA==' })
  expect(serializeBackup(await buildBackup('0.1.0', NOW))).not.toContain('c2FsdA==')
})
test('refuses the file of another app', () => {
  const other = JSON.stringify({ format: 'sfi-prep-backup', schemaVersion: 1, exportedAt: NOW, appVersion: '1', data: { settings: [] } })
  expect(parseBackup(other, NOW).ok).toBe(false)
})
test('declares every table of the spec', () => {
  expect(db.tables.map((t) => t.name).sort()).toEqual(['holdings', 'keys', 'settings', 'trades', 'watchlist'])
})
test('hasUserData is false on a new device and true with one holding', async () => {
  expect(await hasUserData()).toBe(false)
  await db.table('holdings').put({ id: 'h1', symbol: 'ALFA' })
  expect(await hasUserData()).toBe(true)
})
```

- [x] **Step 2: Run** `npx vitest run src/data src/platform src/domain`. Expected: FAIL.
- [x] **Step 3: Implement.**
  - `db.ts`, version 1: `trades: 'id, planId, symbol, status, plan.entryDate'`, `holdings: 'id, symbol'`, `watchlist: 'symbol'`, `settings: 'key'`, `keys: 'id'`. The entry date is inside the stored plan, so the index is `plan.entryDate`. Only `settings` gets a typed property now. The other types arrive with their phases.
  - `backup/schema.ts`: keep `parseBackup`, the size limit, `clip`, the check for future dates and the check for repeated settings. Delete everything about attempts, cards, writings, mocks and versions 1 to 3. Add `z.config({ jitless: true })` at the top, because the Content-Security-Policy forbids generated code.
  - `import.ts`: keep the merge rule for settings (the newer copy wins, `lastBackupAt` is never taken).
  - `theme.ts`: only the key changes. `THEME_COLOR` stays. In `share.test.ts`, the file name becomes `above-par-2026-12-26.json`. Reword comments that mention a drill or a mock exam.
- [x] **Step 4: Run again,** then `npm run verify`. Expected: PASS.
- [x] **Step 5: Commit** `feat(phase-0): add device storage and backup`

---

### Task 0.4: The shell at both sizes

**Files:**
- Copy: `src/ui/*`, `src/app/{App,AppShell,Boot,ErrorBoundary,RestoreScreen,StorageFailureGate,TabBar,routes}.tsx`, `src/app/{bootstrap,version}.ts`, `src/main.tsx`, `src/features/updates/UpdateBanner.tsx`, `src/features/placeholder/ComingSoonScreen.tsx`, `src/features/settings/{AppearanceSection,BackupSection,ImportBackup,SaveBackupButton,StorageStatus}.tsx`, `src/features/settings/backupFiles.ts`, `playwright.config.ts`
- Create: `src/app/navigation.ts`, `src/app/NavIcon.tsx`, `src/app/Sidebar.tsx`, `src/features/more/{MoreScreen,DataScreen,AboutScreen}.tsx`
- Test: `src/app/navigation.test.ts`, `e2e/shell.spec.ts`, `e2e/helpers.ts`

**Interfaces:** Produces

```ts
export type TabId = 'today' | 'trades' | 'portfolio' | 'record' | 'more'
export const NAV_ITEMS: readonly { id: TabId; to: string; label: string }[]   // Today, Trades, Portfolio, Record, More
export function tabFor(pathname: string): TabId | null
// e2e/helpers.ts
export const heading: (page: Page, name: string | RegExp) => Locator
export const firstScreen: (page: Page) => Locator
```

- [x] **Step 1: Write the failing tests.** `tabFor`: `/`, `/stock/ALFA` and `/watchlist` give `today`; `/trades/t1` gives `trades`; `/more/costs` gives `more`; `/nothing` gives `null`. `e2e/shell.spec.ts`, at all three projects:
  1. The five links in the navigation named "Main" open screens with the headings Today, Trades, Portfolio, Track record and More, and the open one has `aria-current="page"`.
  2. On the iPhone project the navigation is at the bottom: its box touches the lower edge. On the desktop projects it is at the left and 224 px wide.
  3. At 1023 px wide the tab bar shows, and at 1024 px the sidebar shows. Exactly one navigation is visible each time.
  4. At 390 px no screen scrolls sideways: `document.documentElement.scrollWidth` is 390 on all nine addresses.
  5. More links to Costs, Account, Data and About. `/more/data` shows "Never backed up". Saving a backup downloads `above-par-<date>.json`. First remove `navigator.share`, as `downloadOnly` does in `../learn-swedish/e2e/settings.spec.ts`, because WebKit may open the share sheet instead.
  6. `/nothing` shows "Not found".
- [x] **Step 2: Set the Playwright projects** and run `npx playwright install webkit chromium`:

```ts
projects: [
  { name: 'iphone-webkit', use: { ...devices['iPhone 17'] } },
  { name: 'desktop-webkit', use: { ...devices['Desktop Safari'], viewport: { width: 1280, height: 800 } } },
  { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
],
webServer: { command: 'npm run build && node scripts/serve-pages.mjs', /* rest unchanged */ },
```

  Run `npx vitest run src/app && npx playwright test e2e/shell.spec.ts`. Expected: FAIL.
- [x] **Step 3: Implement.**
  - `AppShell`: one `<main>`. From Tailwind's `lg` (1024 px) the layout is a row with `<Sidebar className="hidden lg:flex w-56" />` first. Below it, `<TabBar className="lg:hidden" />` comes last. Both read `NAV_ITEMS` and mark the tab from `tabFor`, not from NavLink, because `/stock/ALFA` belongs to Today. The sidebar shows the name "Above Par" at the top.
  - `NavIcon` paths, in the `Icon` frame of the old `TabBar`. Today: the old house. Trades: `M7 20V4M3 8l4-4 4 4M17 4v16M13 16l4 4 4-4`. Portfolio: `M4 8h16v11H4zM9 8V5h6v3`. Record: `M5 21V11M12 21V4M19 21v-7`. More: `M5 12h.01M12 12h.01M19 12h.01`.
  - Routes: `/`, `/trades`, `/portfolio`, `/record`, `/more`, `/more/costs`, `/more/account`, `/more/data`, `/more/about` and `*`. Later phases add the others. Today, Trades, Portfolio, Track record, Costs and Account use `ComingSoonScreen`.
  - `MoreScreen`: `UpdateBanner`, the four links, `AppearanceSection`. `DataScreen`: `BackupSection`, `StorageStatus`. `AboutScreen`: version, "Not investment advice", and the credit to day-trader-skill (MIT).
  - `bootstrap.ts`: `hasProgress` becomes `hasUserData`. `APP_VERSION` is `'0.1.0'`.
  - Texts: `ErrorBoundary` "Your trades and settings are still stored on this device."; `RestoreScreen` "Your data is missing" and "This device held trades or settings before, but they are gone."; `UpdateBanner` "Your data is kept."; `StorageStatus` "The browser may clear your data"; `AppearanceSection` "Match my device"; `BackupSection` "Your trades, holdings and settings live only on this device. To move them, save a backup here and open it on the other device."; `ImportBackup` shows one count, Settings.
  - `ImportBackup` must not copy the old rule for the data marker, which looks at the counts. After an import, call `dataMarker.mark()` if `await hasUserData()`. Otherwise, after a replace, call `dataMarker.clear()`. Test it in `settings.spec.ts`: import a backup that holds only `lastBackupAt`, reload, and the app opens normally instead of "Your data is missing".
- [x] **Step 4: Run at three projects.** Expected: PASS.
- [x] **Step 5: Commit** `feat(phase-0): add the shell with a sidebar and a tab bar`

---

### Task 0.5: Icon, manifest and offline start

**Files:**
- Copy: `scripts/generate-icons.mjs`, `e2e/{pwa,hosting,csp,a11y,privacy,theme}.spec.ts`
- Create (by the script): `public/favicon.svg`, `public/icons/*.png`
- Modify: `index.html`

- [x] **Step 1: Adapt the specs.** Delete every test about Swedish content, audio, the microphone, mocks and answers. Use these screens: `./` Today, `trades` Trades, `portfolio` Portfolio, `record` Track record, `more` More, `more/costs` Costs, `more/account` Account, `more/data` Data, `more/about` About. `pwa.spec.ts` expects name `Above Par` and opens `more/data` offline. `hosting.spec.ts` uses `more/data` as the deep link and `/above-par` for the redirect. `theme.spec.ts` uses the key `par.theme`, reads the button "Save backup" on `more/data`, and expects `rgb(108, 196, 255)`. `a11y.spec.ts` scans all nine screens in Night and Day.
- [x] **Step 2: Run** `npm run test:e2e`. Expected: FAIL, because the icons do not exist.
- [x] **Step 3: Draw the icon:** a grey line for par and a blue price line that ends above it in a white dot. In `generate-icons.mjs`, delete `BLUE` and `YELLOW`, keep `BG = '#142638'`, and set:

```js
const GLYPH = `
  <path d="M176 640h672" fill="none" stroke="#A9B9CA" stroke-width="40" stroke-linecap="round"/>
  <path d="M208 784L416 576L560 672L800 304" fill="none" stroke="#6CC4FF" stroke-width="80" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="800" cy="304" r="72" fill="#F2F4F7"/>`
```

  Run `npm run icons` and paste the printed tags into `index.html` in place of the old ones. Look at `public/icons/icon-192.png`.
- [x] **Step 4: Run** `npm run test:e2e && npm run verify`. Expected: PASS at three projects, 0 axe violations.
- [x] **Step 5: Check for leftovers.** `git add -A && git grep --cached -niE "sfi[ ._-]|swedish|svenska|workout" -- . ':!docs' ':!package-lock.json'`. Expected: only the line in `backup.test.ts` that refuses another app's file.
- [x] **Step 6: Commit** `feat(phase-0): add the icon and the offline start`

---

### Task 0.6: The check and deploy workflow

**Files:** Copy `.github/workflows/verify.yml`. Phase 1 splits it into three workflows.

- [x] **Step 1: Change it.** (Kul kept `master`: see `docs/DECISIONS.md`, row 5. Only the Python step was added.) `refs/heads/master` becomes `refs/heads/main` in both places, and the comment says `main`. After `setup-node`, add:

```yaml
      - uses: actions/setup-python@v7
        with:
          python-version: '3.13'
```

  The versions `checkout@v7`, `setup-node@v7`, `setup-python@v7`, `upload-pages-artifact@v5` and `deploy-pages@v5` existed on 26 Dec 2026.
- [x] **Step 2: Check** with `git grep -n master .github`. Expected: no output. (With `master` kept: only the two `refs/heads/master` lines and the comment.)
- [x] **Step 3: Commit** `ci(phase-0): verify and deploy from main` (committed as `… from master`)

---

### Task 0.7: Publish

- [x] **Step 1: Look for private text.** `git grep -nEi "[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|passphrase *[:=]|account number"`. Show Kul every hit.
- [x] **Step 2: [HUMAN] Read `docs/` before it becomes public.** GitHub Pages on a free account needs a public repository, and a pushed file stays in its history. Kul looks once more at `docs/`, also at `DECISIONS.md` and `PROGRESS.md`, and says "go". If something private is found now, it is also in earlier commits: stop, and ask Kul before rewriting them.
- [x] **Step 3: [HUMAN] Create the repository and turn on Pages, before the first push:**

```bash
gh repo create imkulwant/above-par --public --source . --remote origin
```

  Then on github.com: the repository, Settings, Pages, Source: **GitHub Actions**. Check: `gh api repos/imkulwant/above-par/pages --jq .build_type` prints `workflow`.
- [x] **Step 4: [HUMAN] Push:** `git push -u origin main` (pushed as `master`, see `docs/DECISIONS.md`, row 5)
- [x] **Step 5: Check.** `gh run watch "$(gh run list --limit 1 --json databaseId --jq '.[0].databaseId')" --exit-status` ends with success. `curl -s https://imkulwant.github.io/above-par/ | grep -c "<title>Above Par</title>"` prints `1`.

---

### Task 0.8: Install and accept

- [ ] **Step 1: [HUMAN] Before installing,** open SFI Prep and the workout tracker on both devices, and write down one number from each, such as the last backup date or the number of workouts.
- [ ] **Step 2: [HUMAN] Install.** iPhone, in Safari: Share, Add to Home Screen. Mac, in Safari: File, Add to Dock. The address is `https://imkulwant.github.io/above-par/`.

**Acceptance**

- [ ] [HUMAN] Opens offline from the Home Screen: open once, close, airplane mode on, open again, and visit all five tabs.
- [ ] [HUMAN] Opens offline from the Dock: the same with Wi-Fi off.
- [ ] e2e and axe pass at both sizes: `npm run test:e2e`, 0 failed at three projects.
- [ ] [HUMAN] The other two apps still show the numbers from Step 1.
- [ ] Both languages are checked: `npm run verify` passes.
- [ ] **Phase done:** in `docs/PROGRESS.md`, mark Phase 0 done with the date and set the next task to 1.1. Commit `docs(phase-0): record the result`. Stop, and ask Kul for the go-ahead.
