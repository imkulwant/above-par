import { expect, test, type Page } from '@playwright/test'
import {
  alfaTrade,
  downloadOnly,
  EXAMPLE_NOW,
  FIRST_USE_COSTS,
  firstScreen,
  heading,
  openApp,
  seedStore,
  unlock,
} from './helpers.ts'

// Moving data between devices: the backup file, the CSV of trades, the
// reminder, and the way back after the browser cleared its data.

const NOW = Date.parse(EXAMPLE_NOW)
const DAY = 86_400_000
const YESTERDAY = NOW - DAY

const fund = (id: string, name: string) => ({
  id,
  symbol: null,
  name,
  quantity: 10,
  averagePrice: 100,
  currency: 'SEK',
  sector: 'Funds',
  buyDate: '2026-06-01',
  fxAtBuy: 1,
  typedPrice: 110,
  typedPriceDate: '2027-01-08',
  updatedAt: YESTERDAY,
})

const ORDERED = { status: 'ordered', fill: null, fillDate: null }

/** 3 trades, 2 holdings, 4 watched stocks, and the settings of first use. */
const BACKUP = JSON.stringify({
  format: 'above-par-backup',
  schemaVersion: 1,
  exportedAt: YESTERDAY,
  appVersion: '0.1.0',
  data: {
    trades: [
      alfaTrade('t1', ORDERED),
      alfaTrade('t2', { ...ORDERED, kind: 'real' }),
      alfaTrade('t3', {
        status: 'closed',
        plan: {
          signalDate: '2027-01-01',
          entryDate: '2027-01-04',
          lastExitDate: '2027-02-01',
        },
        fill: 990,
        fillDate: '2027-01-04',
        exit: 1000,
        exitDate: '2027-01-08',
        exitReason: 'other',
        fxAtSell: 0.1132,
      }),
    ],
    holdings: [fund('h1', 'Index fund'), fund('h2', 'Bond fund')],
    watchlist: ['BETA', 'GAMMA', 'DELTA', 'EPSILON'].map((symbol) => ({
      symbol,
      updatedAt: YESTERDAY,
    })),
    settings: [
      { key: 'onboarded', value: true, updatedAt: YESTERDAY },
      { key: 'costs', value: { NSE: FIRST_USE_COSTS }, updatedAt: YESTERDAY },
      {
        key: 'account',
        value: { amount: 500000, currency: 'INR' },
        updatedAt: YESTERDAY,
      },
    ],
  },
})

const chooseBackup = (page: Page, text: string) =>
  page.getByLabel('Backup file').setInputFiles({
    name: 'above-par-2027-01-10.json',
    mimeType: 'application/json',
    buffer: Buffer.from(text),
  })

const preview = (page: Page) =>
  page.getByRole('dialog', { name: 'Import backup' })

test('saves a backup and exports the trades as a table', async ({ page }) => {
  await downloadOnly(page)
  await openApp(page)
  await page.goto('more/data')
  const backup = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save backup' }).click()
  expect((await backup).suggestedFilename()).toBe('above-par-2027-01-11.json')
  const csv = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export trades (CSV)' }).click()
  expect((await csv).suggestedFilename()).toBe(
    'above-par-trades-2027-01-11.csv',
  )
})

test('a backup shows what it holds first, and Replace asks once more', async ({
  page,
}) => {
  await openApp(page)
  await page.goto('more/data')
  await chooseBackup(page, BACKUP)
  await expect(
    preview(page).getByText('3 trades, 2 holdings, 4 watched stocks'),
  ).toBeVisible()
  await expect(
    preview(page).getByRole('radio', { name: 'Add to what is here' }),
  ).toBeChecked()
  await preview(page)
    .getByRole('radio', { name: 'Replace everything here' })
    .check()
  await preview(page).getByRole('button', { name: 'Continue' }).click()
  await page
    .getByRole('dialog', { name: 'Replace everything?' })
    .getByRole('button', { name: 'Replace', exact: true })
    .click()
  await expect(page.getByText('Backup restored')).toBeVisible()
  await page.goto('trades')
  await expect(page.getByRole('article')).toHaveCount(3)
})

test('a damaged file says why and changes nothing', async ({ page }) => {
  await openApp(page)
  await page.goto('more/data')
  await chooseBackup(page, BACKUP.slice(0, 200))
  await expect(page.getByRole('alert')).toHaveText(
    'This is not a backup file (it is not JSON). Nothing was changed.',
  )
  await expect(preview(page)).toHaveCount(0)
  await page.goto('trades')
  await expect(page.getByText('No trades yet')).toBeVisible()
})

test('a change unsaved for 15 days brings a reminder, and saving removes it', async ({
  page,
}) => {
  await downloadOnly(page)
  await openApp(page)
  const reminder = page.getByRole('region', { name: 'Backup reminder' })
  await seedStore(page, 'watchlist', [
    { symbol: 'BETA', updatedAt: NOW - 13 * DAY },
  ])
  await expect(heading(page, 'Today')).toBeVisible()
  await expect(reminder).toHaveCount(0)
  await seedStore(page, 'watchlist', [
    { symbol: 'GAMMA', updatedAt: NOW - 15 * DAY },
  ])
  await expect(reminder).toBeVisible()
  const download = page.waitForEvent('download')
  await reminder.getByRole('button', { name: 'Save backup' }).click()
  await download
  await expect(reminder).toHaveCount(0)
})

test('lost data comes back from a backup: trades, holdings and stars', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('par.hadData', '1'))
  await page.clock.setFixedTime(new Date(EXAMPLE_NOW))
  await page.goto('./')
  await expect(
    page.getByRole('heading', { name: 'Your data is missing' }),
  ).toBeVisible()
  await chooseBackup(page, BACKUP)
  await preview(page).getByRole('button', { name: 'Continue' }).click()
  // The app goes on once the backup is stored. The key to the published data
  // is never in a backup, so the device is unlocked after.
  await expect(firstScreen(page)).toBeVisible()
  await unlock(page)
  await expect(heading(page, 'Today')).toBeVisible()

  await page.goto('trades')
  await expect(page.getByRole('article')).toHaveCount(3)
  await page.goto('portfolio')
  await expect(page.getByRole('row', { name: /Index fund/ })).toBeVisible()
  await expect(page.getByRole('row', { name: /Bond fund/ })).toBeVisible()
  await page.goto('watchlist')
  await expect(
    page.getByRole('list', { name: 'Watchlist' }).getByRole('link'),
  ).toHaveCount(4)
})
