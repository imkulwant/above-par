import { expect, test, type Page } from '@playwright/test'
import {
  alfaTrade,
  FIRST_USE_COSTS,
  heading,
  openApp,
  seedStore,
} from './helpers.ts'

// The hand-made portfolio of Task 6.7 on the example list of Mon 11 Jan:
// ALFA closed at 1,000 and one krona was ₹8.832.

/** Real, open: 100 shares at 1,000, ₹100 commission a side. */
const ALFA = alfaTrade('alfa', {
  kind: 'real',
  shares: 100,
  fill: 1000,
  fxAtBuy: 0.12,
  costs: {
    ...FIRST_USE_COSTS,
    feeTaxPct: 0,
    buyPct: 0,
    sellPct: 0,
    sellFixed: 0,
    feeFixed: 100,
  },
})

const holding = (change: Record<string, unknown>) => ({
  symbol: null,
  sector: 'Funds',
  currency: 'SEK',
  buyDate: '2026-06-01',
  fxAtBuy: 1,
  typedPriceDate: '2027-01-08',
  updatedAt: 0,
  ...change,
})

const HOLDINGS = [
  holding({
    id: 'funds',
    name: 'Index fund',
    quantity: 50,
    averagePrice: 200,
    typedPrice: 220,
  }),
  holding({
    id: 'tech',
    name: 'US software',
    quantity: 10,
    averagePrice: 100,
    currency: 'USD',
    sector: 'Technology',
    fxAtBuy: 10,
    typedPrice: 120,
  }),
]

async function openPortfolio(page: Page) {
  await openApp(page)
  await page.goto('portfolio')
  await expect(heading(page, 'Portfolio')).toBeVisible()
}

async function seedAll(page: Page) {
  await seedStore(page, 'trades', [ALFA])
  await seedStore(page, 'holdings', HOLDINGS)
}

test('an empty portfolio says what comes here', async ({ page }) => {
  await openPortfolio(page)
  await expect(
    page.getByText(
      'Open trades appear here by themselves. Add what you already own.',
    ),
  ).toBeVisible()
})

test('adding a holding asks what is needed, and the price of a listed stock comes by itself', async ({
  page,
}) => {
  await openPortfolio(page)
  await page.getByRole('button', { name: 'Add a holding' }).click()
  const sheet = page.getByRole('dialog', { name: 'Add a holding' })
  for (const name of [
    'Name or symbol',
    'Number',
    'Average price',
    'Currency',
    'Sector',
    'Purchase date',
  ])
    await expect(sheet.getByLabel(name, { exact: true })).toBeVisible()
  const rate = sheet.getByLabel('Kronor for one unit that day')
  await expect(sheet.getByLabel('Currency')).toHaveValue('SEK')
  await expect(rate).toHaveCount(0)
  await sheet.getByLabel('Currency').fill('USD')
  await expect(rate).toBeVisible()

  await sheet.getByLabel('Name or symbol').fill('Index fund')
  await expect(sheet.getByLabel('Price now')).toBeVisible()
  await sheet.getByLabel('Name or symbol').fill('alfa')
  await expect(sheet.getByLabel('Price now')).toHaveCount(0)
  await expect(
    sheet.getByText('Price now ₹1,000.00, from Mon 11 Jan'),
  ).toBeVisible()

  await sheet.getByLabel('Name or symbol').fill('Index fund')
  await sheet.getByLabel('Number').fill('50')
  await sheet.getByLabel('Average price').fill('200')
  await sheet.getByLabel('Currency').fill('SEK')
  await sheet.getByLabel('Sector').fill('Funds')
  await sheet.getByLabel('Purchase date').fill('2026-06-01')
  await sheet.getByLabel('Price now').fill('220')
  await sheet.getByRole('button', { name: 'Save' }).click()
  const fund = page.getByRole('row', { name: /Index fund/ })
  await expect(fund).toContainText('11,000 kr')
  await expect(fund).toContainText('Price from Mon 11 Jan')
})

test('the three positions add up, once the rate for USD is in', async ({
  page,
}) => {
  await openPortfolio(page)
  await seedAll(page)
  await expect(
    page.getByText("Enter today's rate for USD to include it."),
  ).toBeVisible()
  await page.getByLabel('Kronor for one USD today').fill('9,4')
  await page.getByRole('button', { name: 'Save the rate' }).click()
  const totals = page.getByRole('region', { name: 'Value' })
  await expect(totals.getByText('33,602 kr')).toBeVisible()
  await expect(totals.getByText('₹296,777')).toBeVisible()
  await expect(totals.getByText('Profit after costs 1,580 kr')).toBeVisible()
  await expect(
    totals.getByText('of which exchange rate −1,278 kr'),
  ).toBeVisible()
  await expect(
    page.getByText("Enter today's rate for USD to include it."),
  ).toHaveCount(0)
})

test('the loss if every stop is hit, and what has no stop', async ({
  page,
}) => {
  await openPortfolio(page)
  await seedAll(page)
  const risk = page.getByRole('region', { name: 'Risk' })
  await expect(
    risk.getByText(
      'If every stop is hit: −589 kr, compared with what you paid',
    ),
  ).toBeVisible()
  await expect(
    risk.getByRole('list', { name: 'Without a stop' }).getByRole('listitem'),
  ).toHaveText(['Index fund', 'US software'])
})

test('paper and real money are never added together', async ({ page }) => {
  await openPortfolio(page)
  await seedAll(page)
  await seedStore(page, 'trades', [
    alfaTrade('paper', { kind: 'paper', shares: 10 }),
  ])
  const value = page.getByRole('region', { name: 'Value' })
  await expect(value.getByText('11,000 kr')).toHaveCount(0)
  await page.getByRole('radio', { name: 'Paper' }).check()
  // Only the paper trade: 10 × 1,000 ÷ 8.832.
  await expect(value.getByText('1,132 kr')).toBeVisible()
  await expect(page.getByRole('row', { name: /Index fund/ })).toHaveCount(0)
  await page.getByRole('radio', { name: 'Real money' }).check()
  await expect(page.getByRole('row', { name: /Index fund/ })).toHaveCount(1)
})

test('stacked on a phone, side by side on a wide screen', async ({ page }) => {
  await openPortfolio(page)
  await seedAll(page)
  const table = page.getByRole('table', { name: 'Positions' })
  const splits = page.getByRole('region', { name: 'Split' })
  await page.setViewportSize({ width: 390, height: 844 })
  let t = (await table.boundingBox())!
  let s = (await splits.boundingBox())!
  expect(s.y).toBeGreaterThanOrEqual(t.y + t.height - 1)
  await page.setViewportSize({ width: 1280, height: 800 })
  t = (await table.boundingBox())!
  s = (await splits.boundingBox())!
  expect(s.x).toBeGreaterThanOrEqual(t.x + t.width - 1)
})
