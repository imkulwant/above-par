import { expect, type Page } from '@playwright/test'

// Locators and flows shared by the specs.

export const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { name, level: 1 })

/** The first screen of the app: the lock on a new device, Today after. */
export const firstScreen = (page: Page) =>
  heading(page, /^(Today|Unlock Above Par|What does your broker charge\?)$/)

/**
 * The key takes 600,000 rounds to derive, on purpose. With many browsers
 * doing it at once that can take longer than the usual 5 seconds.
 */
export const UNLOCK_TIMEOUT = 20_000

const FIRST_USE = 'What does your broker charge?'

/** Opens the app, unlocking this device first if it is locked. Ends on Today, or on first use. */
export async function unlock(page: Page, passphrase = 'above-par-example') {
  await page.goto('./')
  await expect(firstScreen(page)).toBeVisible()
  if (await heading(page, 'Unlock Above Par').isVisible()) {
    await page.getByLabel('Passphrase').fill(passphrase)
    await page.getByRole('button', { name: 'Unlock' }).click()
  }
  await expect(
    heading(page, /^(Today|What does your broker charge\?)$/),
  ).toBeVisible({
    timeout: UNLOCK_TIMEOUT,
  })
}

/** Monday 11 Jan 2027, after the example list was published. */
export const EXAMPLE_NOW = '2027-01-11T14:00:00+01:00'

/**
 * Opens the app at a fixed time and unlocks it with the example passphrase.
 * Unless `onboarded` is false, it then completes first use: India's standard
 * charges, every other cost 0, an account of ₹500,000 and 4 weeks.
 * The clock must be fixed before the first page loads.
 */
export async function openApp(
  page: Page,
  options: { now?: string; onboarded?: boolean } = {},
) {
  await page.clock.setFixedTime(new Date(options.now ?? EXAMPLE_NOW))
  await unlock(page)
  if (options.onboarded === false) return
  if (await heading(page, FIRST_USE).isVisible()) {
    await page
      .getByRole('button', { name: "Fill in India's standard charges" })
      .click()
    await page.getByRole('button', { name: 'Set empty fields to 0' }).click()
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.getByRole('textbox', { name: 'Amount' }).fill('500000')
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.getByRole('button', { name: 'Done' }).click()
  }
  await expect(heading(page, 'Today')).toBeVisible()
}

/**
 * Removes the share sheet, so a saved backup is a plain download. WebKit may
 * otherwise open the share sheet, which a test cannot close.
 */
export async function downloadOnly(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {
      value: undefined,
      configurable: true,
    })
  })
}

/** Every screen of Phase 0: its address and its heading. */
export const SCREENS: readonly (readonly [string, string])[] = [
  ['./', 'Today'],
  ['trades', 'Trades'],
  ['portfolio', 'Portfolio'],
  ['record', 'Track record'],
  ['more', 'More'],
  ['more/costs', 'Costs'],
  ['more/account', 'Account'],
  ['more/data', 'Data'],
  ['more/about', 'About'],
]

/** The costs first use saves: India's standard charges, every other cost 0. */
export const FIRST_USE_COSTS = {
  feePct: 0,
  feeFixed: 0,
  feePerShare: 0,
  feeMin: 0,
  feeMax: 0,
  feeTaxPct: 18,
  buyPct: 0.1187,
  sellPct: 0.1037,
  sellFixed: 15.34,
  fxPct: 0,
  spreadPct: 0,
  holdPct: 0,
  feeCurrency: 'trade',
}

/**
 * A stored trade, in the shape of `Trade` in src/domain/types.ts: the plan
 * of ALFA from the list of 11 Jan, bought at 1010 on 12 Jan with its
 * standing order set. `change` replaces fields, and `change.plan` fields of
 * the plan.
 */
export function alfaTrade(
  id: string,
  change: Record<string, unknown> = {},
): Record<string, unknown> {
  const { plan, ...rest } = change
  return {
    id,
    planId: '2027-01-12-ALFA-20',
    kind: 'paper',
    symbol: 'ALFA',
    name: 'Alfa Industries',
    status: 'open',
    plan: {
      limit: 1012.5,
      stop: 950,
      target: 1075,
      atr: 25,
      hold: 20,
      tick: 0.1,
      signalDate: '2027-01-11',
      entryDate: '2027-01-12',
      lastExitDate: '2027-02-09',
      ...(plan as object | undefined),
    },
    shares: 77,
    fill: 1010,
    fillDate: '2027-01-12',
    exit: null,
    exitDate: null,
    exitReason: null,
    costs: FIRST_USE_COSTS,
    realCosts: null,
    fxAtBuy: 0.1132,
    fxAtSell: null,
    exitsSetAt: 0,
    notes: '',
    splitsApplied: [],
    createdAt: 0,
    updatedAt: 0,
    ...rest,
  }
}

/**
 * Writes rows straight into one table of the device's database, then reloads
 * so the screens read them.
 */
export async function seedStore(page: Page, store: string, rows: object[]) {
  await page.evaluate(
    ([name, values]) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('above-par')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const tx = db.transaction(name, 'readwrite')
          for (const row of values) tx.objectStore(name).put(row)
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onerror = () => reject(tx.error)
        }
      }),
    [store, rows] as const,
  )
  await page.reload()
}

/** Each trade has the shape of `Trade` in src/domain/types.ts. */
export async function seedTrades(page: Page, trades: object[]) {
  await seedStore(page, 'trades', trades)
}

/** The value of one setting stored on the device, read straight from its database. */
export async function storedSetting(page: Page, key: string) {
  return page.evaluate(
    (name) =>
      new Promise<unknown>((resolve, reject) => {
        const open = indexedDB.open('above-par')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const read = db
            .transaction('settings')
            .objectStore('settings')
            .get(name) as IDBRequest<{ value: unknown } | undefined>
          read.onsuccess = () => {
            db.close()
            resolve(read.result?.value)
          }
          read.onerror = () => reject(read.error)
        }
      }),
    key,
  )
}

/** The trades stored on the device, read straight from its database. */
export async function storedTrades(page: Page) {
  return page.evaluate(
    () =>
      new Promise<Record<string, unknown>[]>((resolve, reject) => {
        const open = indexedDB.open('above-par')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const read = db
            .transaction('trades')
            .objectStore('trades')
            .getAll() as IDBRequest<Record<string, unknown>[]>
          read.onsuccess = () => {
            db.close()
            resolve(read.result)
          }
          read.onerror = () => reject(read.error)
        }
      }),
  )
}
