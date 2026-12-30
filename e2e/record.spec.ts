import { expect, test, type Page } from '@playwright/test'
import { heading, openApp } from './helpers.ts'

// The example record of Task 8.2: 30 closed plans of 4 weeks, 20 signalled in
// December and 10 in January, with a predicted chance of 48% and par 46%.
// 14 made 1.25R, one 0.05R (less than the cost) and 15 lost 1.25R. Every
// signal day has a row for all stocks: −0.02R and a profit in 45%. One plan
// of 1 week has closed.

// A service worker would answer from its cache before the routes below.
test.use({ serviceWorkers: 'block' })

async function openRecord(page: Page, hold?: string) {
  await page.goto('record')
  await expect(heading(page, 'Track record')).toBeVisible()
  if (hold) await page.getByRole('radio', { name: hold }).check()
}

const summary = (page: Page) =>
  page.getByRole('region', { name: 'All closed trades' })
const against = (page: Page) =>
  page.getByRole('region', { name: 'Top 10 against all stocks' })

test('4 weeks: the predicted chance against what happened', async ({
  page,
}) => {
  await openApp(page)
  await openRecord(page, '4 weeks')
  const all = summary(page)
  for (const text of [
    '30 closed trades',
    'Predicted 48%',
    'Par 46%',
    'Made a profit 47%',
    'Average −0.10R after 0.15% cost per side',
  ])
    await expect(all).toContainText(text)
})

test('1 week: with fewer than 30 it is too early, and no rate is shown', async ({
  page,
}) => {
  await openApp(page)
  await openRecord(page, '1 week')
  const all = summary(page)
  await expect(all).toContainText('1 of 30 closed trades. Too early to say.')
  await expect(all).not.toContainText('%')
})

test('the top 10 against all stocks, over the same days', async ({ page }) => {
  await openApp(page)
  await openRecord(page, '4 weeks')
  const both = against(page)
  await expect(both).toContainText('Top 10: average −0.10R')
  await expect(both).toContainText('All stocks: average −0.02R')
  await expect(both).toContainText('25 signal days')
})

test('each month has its own line, without a rate below 30', async ({
  page,
}) => {
  await openApp(page)
  await openRecord(page, '4 weeks')
  const months = page.getByRole('table', { name: 'By month' })
  const january = months.getByRole('row', { name: /January 2027/ })
  const december = months.getByRole('row', { name: /December 2026/ })
  await expect(january).toContainText('10 closed trades')
  await expect(december).toContainText('20 closed trades')
  for (const row of [january, december]) {
    await expect(row).toContainText('Too few to say')
    await expect(row).not.toContainText('%')
  }
})

test('the backtest is apart and labelled', async ({ page }) => {
  await openApp(page)
  await openRecord(page)
  const backtest = page.getByRole('region', {
    name: 'Backtest, not the track record',
  })
  await expect(
    backtest.getByRole('heading', { name: 'Backtest, not the track record' }),
  ).toBeVisible()
  await expect(backtest).toContainText(
    'Calculated on past prices before the app existed. Real results are often worse.',
  )
})

test('the page says what it follows and what 30 trades can prove', async ({
  page,
}) => {
  await openApp(page)
  await openRecord(page)
  await expect(
    page.getByText("This follows the rule's own prices, not your trades."),
  ).toBeVisible()
  await expect(
    page.getByText(
      'Trades overlap in time, so 30 trades prove less than they seem to.',
    ),
  ).toBeVisible()
})

test('only this page loads the record, and a month that fails is said', async ({
  page,
}) => {
  const loaded: string[] = []
  page.on('request', (request) => {
    if (/\/data\/record-/.test(request.url())) loaded.push(request.url())
  })
  await openApp(page)
  for (const [path, title] of [
    ['trades', 'Trades'],
    ['portfolio', 'Portfolio'],
    ['stock/ALFA', 'Alfa Industries'],
  ] as const) {
    await page.goto(path)
    await expect(heading(page, title)).toBeVisible()
  }
  expect(loaded).toEqual([])

  await page.route('**/data/record-2027-01.*.bin', (route) =>
    route.fulfill({ status: 404 }),
  )
  await openRecord(page, '4 weeks')
  await expect(page.getByText('One month could not be loaded.')).toBeVisible()
  await expect(
    page
      .getByRole('table', { name: 'By month' })
      .getByRole('row', { name: /December 2026/ }),
  ).toContainText('20 closed trades')
  expect(loaded.length).toBeGreaterThan(0)
})

test('side by side from 1024 px, stacked on the phone', async ({ page }) => {
  await openApp(page)
  await openRecord(page, '4 weeks')
  const table = await summary(page).boundingBox()
  const comparison = await against(page).boundingBox()
  expect(table && comparison).toBeTruthy()
  if (page.viewportSize()!.width >= 1024) {
    expect(comparison!.x).toBeGreaterThan(table!.x + table!.width - 1)
    expect(Math.abs(comparison!.y - table!.y)).toBeLessThan(table!.height)
  } else {
    expect(comparison!.y).toBeGreaterThan(table!.y + table!.height - 1)
  }
})
