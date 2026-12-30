import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import {
  alfaTrade,
  heading,
  openApp,
  seedTrades,
  storedTrades,
} from './helpers.ts'

// Following a trade to its exit. Most cases use the example list of Mon 11
// Jan. The later list of Fri 15 Jan, in `.data-later/` (npm run example), has
// four more sessions: ALFA bought at 1010 on 12 Jan and reached its target on
// 15 Jan. It is sealed with the same salt, so the device keeps its key.

// A service worker would answer from its cache before the route below.
test.use({ serviceWorkers: 'block' })

const FRIDAY = '2027-01-15T14:00:00+01:00'
const LATER = new URL('../.data-later/', import.meta.url)

/** From now on the site serves the list of Fri 15 Jan. */
async function serveLaterData(page: Page) {
  await page.route('**/data/**', async (route) => {
    const name = new URL(route.request().url()).pathname.split('/data/')[1]!
    const body = await readFile(new URL(name, LATER))
    await route.fulfill({
      body,
      contentType: name.endsWith('.json')
        ? 'application/json'
        : 'application/octet-stream',
    })
  })
}

const trade = alfaTrade

/** Entered on Mon 4 Jan: day 6 of 20 on 11 Jan, between stop and target. */
const FROM_4_JAN = {
  plan: {
    signalDate: '2027-01-01',
    entryDate: '2027-01-04',
    lastExitDate: '2027-02-01',
  },
  fill: 990,
  fillDate: '2027-01-04',
}

/** Entered on Fri 8 Jan: day 2 on 11 Jan, when the standing order is due. */
const FROM_8_JAN = {
  plan: {
    signalDate: '2027-01-07',
    entryDate: '2027-01-08',
    lastExitDate: '2027-02-05',
  },
  fill: 1001.7,
  fillDate: '2027-01-08',
  exitsSetAt: null,
}

const CLOSED = {
  status: 'closed',
  exit: 1075,
  exitDate: '2027-01-15',
  exitReason: 'target',
  fxAtSell: 0.114,
}

const cards = (page: Page) => page.getByRole('article')
const card = (page: Page, name = 'Alfa Industries') =>
  page.getByRole('article', { name })
const section = (page: Page, name: 'Paper' | 'Real money') =>
  page.getByRole('region', { name })
const TARGET = 'The price reached your target. Did your broker sell?'

async function openTrades(
  page: Page,
  trades: object[],
  options: { now?: string; later?: boolean } = {},
) {
  if (options.later) await serveLaterData(page)
  await openApp(page, { now: options.now })
  await page.goto('trades')
  await expect(heading(page, 'Trades')).toBeVisible()
  await seedTrades(page, trades)
}

test('an order is followed to its exit', async ({ page }) => {
  await openApp(page)
  await page.goto('stock/ALFA')
  await page.getByRole('button', { name: 'I bought this' }).click()
  await page
    .getByRole('dialog', { name: 'I bought this' })
    .getByRole('button', { name: 'Save as ordered' })
    .click()
  await expect(heading(page, 'Trades')).toBeVisible()

  await page.clock.setFixedTime(new Date(FRIDAY))
  await serveLaterData(page)
  await page.reload()
  await card(page).getByRole('button', { name: 'Yes' }).click()
  await card(page)
    .getByRole('textbox', { name: 'Price paid per share' })
    .fill('1 010')
  await card(page).getByRole('button', { name: 'Save' }).click()
  await expect(card(page).getByText(TARGET)).toBeVisible()

  await card(page).getByRole('button', { name: 'Yes' }).click()
  const sold = page.getByRole('dialog', { name: 'I sold this' })
  const price = sold.getByRole('textbox', { name: 'Price per share' })
  await expect(price).toHaveValue('1075.00')
  await price.fill('1 075')
  await sold.getByRole('button', { name: 'Save' }).click()
  const closed = section(page, 'Paper').getByRole('region', { name: 'Closed' })
  await expect(closed.getByText('+₹4,812')).toBeVisible()
  await expect(closed.getByText('+1.25R')).toBeVisible()
  const [saved] = await storedTrades(page)
  expect(saved).toMatchObject({
    status: 'closed',
    exit: 1075,
    exitDate: '2027-01-15',
    exitReason: 'target',
  })
})

test('No keeps the question at the top, also after a reload', async ({
  page,
}) => {
  await openTrades(
    page,
    [
      trade('target'),
      trade('later', {
        symbol: 'BETA',
        name: 'Beta Textiles',
        plan: {
          limit: 405,
          stop: 380,
          target: 430,
          atr: 10,
          tick: 0.05,
          signalDate: '2027-01-12',
          entryDate: '2027-01-13',
          lastExitDate: '2027-02-10',
        },
        fill: 400,
        fillDate: '2027-01-13',
      }),
    ],
    { now: FRIDAY, later: true },
  )
  await expect(cards(page).first()).toContainText(TARGET)
  await card(page).getByRole('button', { name: 'No' }).click()
  await expect(card(page).getByText('Sell at the next opening.')).toBeVisible()
  await page.reload()
  await expect(cards(page).first()).toContainText(TARGET)
})

test('the standing order, with what the broker may need', async ({ page }) => {
  await openTrades(page, [trade('a', FROM_8_JAN)])
  await expect(
    card(page).getByText(
      'Set your standing sell order now: stop ₹950.00, target ₹1,075.00, 77 shares.',
    ),
  ).toBeVisible()
  await expect(
    card(page).getByText(
      'Your broker may need a signed DDPI, or the order is rejected.',
    ),
  ).toBeVisible()
  await expect(
    card(page).getByText(
      'Choose a market order with price protection if your broker has it. Otherwise set the limit at ₹937.50.',
    ),
  ).toBeVisible()
  await card(page).getByRole('button', { name: 'I have set it' }).click()
  await expect(
    card(page).getByText('Set your standing sell order now', { exact: false }),
  ).toHaveCount(0)
})

test('a held trade shows its day, its result so far and the updated chance', async ({
  page,
}) => {
  await openTrades(page, [trade('a', FROM_4_JAN)])
  await expect(card(page).getByText('Hold, day 6 of 20.')).toBeVisible()
  // Bought at 990, the close on 11 Jan was 1,000.
  await expect(card(page).getByText(/^Result so far \+₹/)).toBeVisible()
  await expect(
    card(page).getByText(/^Chance of a profit now \d+%/),
  ).toBeVisible()
  await expect(
    card(page).getByText('par for a new trade is 46%', { exact: false }),
  ).toBeVisible()
})

test('I sold this asks price, day, reason and the charges', async ({
  page,
}) => {
  await openTrades(page, [trade('a', FROM_8_JAN)])
  await card(page).getByRole('button', { name: 'I sold this' }).click()
  const sold = page.getByRole('dialog', { name: 'I sold this' })
  await expect(
    sold.getByRole('textbox', { name: 'Price per share' }),
  ).toBeVisible()
  const day = sold.getByRole('combobox', { name: 'Day' })
  await expect(day.getByRole('option')).toHaveText(['Fri 8 Jan', 'Mon 11 Jan'])
  for (const reason of ['Target', 'Stop', 'Last day', 'Other'])
    await expect(sold.getByRole('radio', { name: reason })).toBeVisible()
  await expect(
    sold.getByRole('textbox', {
      name: 'All charges for buying and selling, if you know them',
    }),
  ).toHaveValue('')
  await sold.getByRole('textbox', { name: 'Price per share' }).fill('1 000')
  await sold.getByRole('radio', { name: 'Other' }).check()
  await sold.getByRole('button', { name: 'Save' }).click()
  const [saved] = await storedTrades(page)
  expect(saved).toMatchObject({
    status: 'closed',
    exit: 1000,
    exitDate: '2027-01-11',
    exitReason: 'other',
    realCosts: null,
  })
})

test('questions first, paper and real apart with their own totals', async ({
  page,
}) => {
  await openTrades(page, [
    trade('held', { ...FROM_4_JAN, name: 'Held first' }),
    trade('exits', { ...FROM_8_JAN, name: 'Exits second' }),
    trade('asked', {
      ...FROM_8_JAN,
      name: 'Asked third',
      status: 'ordered',
      fill: null,
      fillDate: null,
    }),
    trade('real', { ...CLOSED, kind: 'real', name: 'Real closed' }),
  ])
  await expect(section(page, 'Paper').getByRole('article')).toHaveCount(3)
  await expect(
    section(page, 'Paper').getByRole('article').getByRole('heading'),
  ).toHaveText(['Asked third', 'Exits second', 'Held first'])
  await expect(section(page, 'Real money').getByRole('article')).toHaveCount(1)
  await expect(
    section(page, 'Real money').getByText('Closed trades +₹4,812'),
  ).toBeVisible()
  await expect(
    section(page, 'Paper').getByText(/^Open trades so far/),
  ).toBeVisible()
})

test('a closed trade can be edited and deleted, and keeps its notes', async ({
  page,
}) => {
  await openTrades(page, [trade('a', CLOSED)])
  await card(page).getByRole('link', { name: 'Alfa Industries' }).click()
  await expect(heading(page, 'Alfa Industries')).toBeVisible()

  await page.getByRole('textbox', { name: 'Notes' }).fill('Sold at the target.')
  await page.getByRole('button', { name: 'Save notes' }).click()
  await expect(
    page.getByRole('status').filter({ hasText: 'Saved.' }),
  ).toBeVisible()
  await page.reload()
  await expect(page.getByRole('textbox', { name: 'Notes' })).toHaveValue(
    'Sold at the target.',
  )

  await page.getByRole('button', { name: 'Edit the sale' }).click()
  const sold = page.getByRole('dialog', { name: 'I sold this' })
  await sold.getByRole('textbox', { name: 'Price per share' }).fill('1 070')
  await sold.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('₹1,070.00')).toBeVisible()

  await page.getByRole('button', { name: 'Delete this trade' }).click()
  const confirm = page.getByRole('dialog', { name: 'Delete this trade?' })
  await confirm.getByRole('button', { name: 'Delete' }).click()
  await expect(heading(page, 'Trades')).toBeVisible()
  await expect(cards(page)).toHaveCount(0)
  expect(await storedTrades(page)).toEqual([])
})

test('the later list is close to par', async ({ page }) => {
  await serveLaterData(page)
  await openApp(page, { now: FRIDAY })
  await expect(
    page.getByText(
      'These chances are close to par. Treat the order as a rough ranking.',
    ),
  ).toBeVisible()
})
