import { expect, test, type Page } from '@playwright/test'
import { heading, openApp, seedTrades, storedTrades } from './helpers.ts'

// "I bought this" and the question after the entry session. The example list
// is from Mon 11 Jan 2027, entry Tue 12 Jan. Its prices end on 11 Jan, so the
// trades that need a price from the rule are entered on Fri 8 Jan.

/** The costs first use saves: India's standard charges, every other cost 0. */
const COSTS = {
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

/** An ordered ALFA trade entered on Fri 8 Jan. That day opened at 1,001.70. */
function trade(id: string, change: Record<string, unknown> = {}) {
  const { plan, ...rest } = change
  return {
    id,
    planId: '2027-01-08-ALFA-20',
    kind: 'paper',
    symbol: 'ALFA',
    name: 'Alfa Industries',
    status: 'ordered',
    plan: {
      limit: 1012.5,
      stop: 950,
      target: 1075,
      atr: 25,
      hold: 20,
      tick: 0.1,
      signalDate: '2027-01-07',
      entryDate: '2027-01-08',
      lastExitDate: '2027-02-05',
      ...(plan as object | undefined),
    },
    shares: 77,
    fill: null,
    fillDate: null,
    exit: null,
    exitDate: null,
    exitReason: null,
    costs: COSTS,
    realCosts: null,
    fxAtBuy: null,
    fxAtSell: null,
    exitsSetAt: null,
    notes: '',
    splitsApplied: [],
    createdAt: 0,
    updatedAt: 0,
    ...rest,
  }
}

const card = (page: Page) =>
  page.getByRole('article', { name: 'Alfa Industries' })
const sheet = (page: Page) =>
  page.getByRole('dialog', { name: 'I bought this' })

async function openTrades(page: Page, trades: object[]) {
  await openApp(page)
  await page.goto('trades')
  await expect(heading(page, 'Trades')).toBeVisible()
  await seedTrades(page, trades)
}

const SET_EXITS = (shares: number) =>
  `Set your standing sell order now: stop ₹950.00, target ₹1,075.00, ${shares} shares.`

test('I bought this saves an ordered paper trade', async ({ page }) => {
  await openApp(page)
  await page.goto('stock/ALFA')
  await page.getByRole('button', { name: 'I bought this' }).click()
  await expect(sheet(page).getByRole('radio', { name: 'Paper' })).toBeChecked()
  await expect(
    sheet(page).getByRole('radio', { name: 'Real money' }),
  ).not.toBeChecked()
  await expect(
    sheet(page).getByRole('textbox', { name: 'Shares' }),
  ).toHaveValue('77')
  await sheet(page).getByRole('button', { name: 'Save as ordered' }).click()
  await expect(heading(page, 'Trades')).toBeVisible()
  await expect(
    card(page).getByText(
      'Buy at ₹1,012.50 or less, delivery, next session only.',
    ),
  ).toBeVisible()
  const [saved] = await storedTrades(page)
  expect(saved).toMatchObject({
    planId: '2027-01-12-ALFA-20',
    kind: 'paper',
    status: 'ordered',
    shares: 77,
  })
})

test('Yes asks for the price, filled in with the price of the rule', async ({
  page,
}) => {
  await openTrades(page, [trade('a')])
  await expect(
    card(page).getByText('Did you buy Alfa Industries?'),
  ).toBeVisible()
  for (const name of ['Yes', 'Partly', 'No'])
    await expect(card(page).getByRole('button', { name })).toBeVisible()
  await card(page).getByRole('button', { name: 'Yes' }).click()
  const price = card(page).getByRole('textbox', {
    name: 'Price paid per share',
  })
  await expect(price).toHaveValue('1001.70')
  await price.fill('1 010,00')
  await card(page).getByRole('button', { name: 'Save' }).click()
  await expect(card(page).getByText(SET_EXITS(77))).toBeVisible()
  const [saved] = await storedTrades(page)
  expect(saved).toMatchObject({
    status: 'open',
    fill: 1010,
    fillDate: '2027-01-08',
  })
  expect(saved!.fxAtBuy).toBeCloseTo(1 / 8.832, 8)
})

test('Partly asks for the shares, from 1 to the shares ordered', async ({
  page,
}) => {
  await openTrades(page, [trade('a')])
  await card(page).getByRole('button', { name: 'Partly' }).click()
  const shares = card(page).getByRole('textbox', { name: 'Shares bought' })
  const save = card(page).getByRole('button', { name: 'Save' })
  for (const wrong of ['0', '78']) {
    await shares.fill(wrong)
    await save.click()
    await expect(
      card(page).getByText('Enter a whole number from 1 to 77.'),
    ).toBeVisible()
  }
  await shares.fill('40')
  await save.click()
  await expect(card(page).getByText(SET_EXITS(40))).toBeVisible()
})

test('No records that it was not bought', async ({ page }) => {
  await openTrades(page, [trade('a')])
  await card(page).getByRole('button', { name: 'No' }).click()
  await expect(
    card(page).getByText('Not bought. Do not chase it.'),
  ).toBeVisible()
  await expect(card(page).getByRole('button', { name: 'Yes' })).toHaveCount(0)
  await expect(
    card(page).getByRole('button', { name: 'I did buy it' }),
  ).toHaveCount(0)
})

test('not filled by the rule offers I did buy it', async ({ page }) => {
  // The low on 8 Jan was 1,000.40, so a limit of 990 was never reached.
  await openTrades(page, [trade('a', { plan: { limit: 990 } })])
  await expect(
    card(page).getByText('Not bought. Do not chase it.'),
  ).toBeVisible()
  await card(page).getByRole('button', { name: 'I did buy it' }).click()
  await card(page)
    .getByRole('textbox', { name: 'Price paid per share' })
    .fill('990')
  await card(page).getByRole('button', { name: 'Save' }).click()
  await expect(card(page).getByText(SET_EXITS(77))).toBeVisible()
})

test('costs for this trade change this trade only', async ({ page }) => {
  await openApp(page)
  await page.goto('stock/ALFA')
  await page.getByRole('button', { name: 'I bought this' }).click()
  await sheet(page)
    .getByRole('button', { name: 'Costs for this trade' })
    .click()
  const fixed = sheet(page).getByRole('textbox', {
    name: 'Fixed commission per order',
  })
  await expect(fixed).toHaveValue('0')
  await fixed.fill('20')
  await sheet(page)
    .getByRole('button', { name: 'Use these costs for this trade' })
    .click()
  await sheet(page).getByRole('button', { name: 'Save as ordered' }).click()
  await expect(heading(page, 'Trades')).toBeVisible()
  const [saved] = await storedTrades(page)
  expect(saved!.costs).toMatchObject({ feeFixed: 20 })
  await page.goto('more/costs')
  await expect(
    page.getByRole('textbox', { name: 'Fixed commission per order' }),
  ).toHaveValue('0')
})

test('no I bought this on a stale list or an older row', async ({ page }) => {
  await openApp(page, { now: '2027-01-12T14:00:00+01:00' })
  await page.goto('stock/ALFA')
  await expect(
    page.getByRole('region', { name: 'Chance of a profit' }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'I bought this' })).toHaveCount(
    0,
  )
  await openApp(page)
  await page.goto('stock/LAMBDA')
  await expect(
    page.getByRole('region', { name: 'Chance of a profit' }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'I bought this' })).toHaveCount(
    0,
  )
})

test('five open trades of that kind give a warning, and it still saves', async ({
  page,
}) => {
  const open = { status: 'open', fill: 1001.7, fillDate: '2027-01-08' }
  await openApp(page)
  await page.goto('stock/ALFA')
  await seedTrades(
    page,
    ['a', 'b', 'c', 'd', 'e'].map((id) => trade(id, open)),
  )
  await page.getByRole('button', { name: 'I bought this' }).click()
  const warning = sheet(page).getByText(
    'You already have 5 open trades, your own limit.',
  )
  await expect(warning).toBeVisible()
  await sheet(page).getByRole('radio', { name: 'Real money' }).check()
  await expect(warning).toHaveCount(0)
  await sheet(page).getByRole('radio', { name: 'Paper' }).check()
  await sheet(page).getByRole('button', { name: 'Save as ordered' }).click()
  await expect(heading(page, 'Trades')).toBeVisible()
  await expect(card(page)).toHaveCount(6)
})
