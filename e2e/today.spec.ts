import { expect, test, type Page } from '@playwright/test'
import { heading, openApp, storedSetting } from './helpers.ts'

// The example data of Task 5.7, with the costs and account openApp enters.

const stockList = (page: Page) => page.getByRole('list', { name: 'Stocks' })
const rows = (page: Page) => stockList(page).getByRole('link')
// A row's name is the text it shows, from its rank to par.
const row = (page: Page, name: string) =>
  rows(page).filter({ has: page.getByText(name, { exact: true }) })
const search = (page: Page) =>
  page.getByRole('searchbox', { name: 'Search stocks' })

test('Today shows the date, the market and the top 10, each with par', async ({
  page,
}) => {
  await openApp(page)
  await expect(page.getByText('Prices from Mon 11 Jan')).toBeVisible()
  const market = page.getByRole('region', { name: 'Market' })
  await expect(market).toContainText('Nifty 50 23,456.70')
  await expect(market).toContainText('1 kr = ₹8.83')
  await expect(market).toContainText(
    '58% of stocks above their 200-day average',
  )

  await expect(rows(page)).toHaveCount(10)
  const first = rows(page).first()
  await expect(first).toHaveAccessibleName(
    /^1\s*Alfa Industries\b.*49%\s*par is 46%/,
  )
  await expect(first).toContainText('49%')
  await expect(first).toContainText('par is 46%')
  for (const link of await rows(page).all())
    await expect(link).toContainText(/\d+%.*par is \d+%/)

  await expect(row(page, 'Alfa Industries')).toContainText('Above par')
  await expect(row(page, 'Beta Textiles')).not.toContainText('Above par')

  // The example method beat par, so the sentence about rough ranking is absent.
  await expect(page.getByText(/close to par/)).toHaveCount(0)
  await expect(page.getByText('No trade today')).toHaveCount(0)
  await expect(page.getByText(/Prices have moved/)).toHaveCount(0)
})

test('Show all lists every stock, with the reason for 0 shares and an older date', async ({
  page,
}) => {
  await openApp(page)
  await page.getByRole('button', { name: 'Show all' }).click()
  await expect(rows(page)).toHaveCount(12)
  for (const link of await rows(page).all())
    await expect(link).toContainText(/\d+%.*par is \d+%/)
  await expect(row(page, 'Mu Tyres')).toContainText(
    '0 shares: one share is above your largest loss per trade',
  )
  await expect(row(page, 'Mu Tyres')).toHaveAccessibleName(
    /0 shares: one share is above your largest loss per trade/,
  )
  await expect(row(page, 'Lambda Finance')).toContainText('From Thu 7 Jan')
  await expect(page.getByText('No trade today')).toHaveCount(0)

  await page.getByRole('button', { name: 'Show the top 10' }).click()
  await expect(rows(page)).toHaveCount(10)
})

test('search finds any stock by symbol or name', async ({ page }) => {
  await openApp(page)
  for (const text of ['gam', 'Gamma']) {
    await search(page).fill(text)
    await expect(rows(page)).toHaveCount(1)
    await expect(rows(page).first()).toHaveAccessibleName(
      /^\d+\s*Gamma Power\b/,
    )
  }
  // Outside the top 10.
  await search(page).fill('lambda')
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page).first()).toContainText('From Thu 7 Jan')

  await search(page).fill('xyz')
  await expect(
    page.getByText('No stock in the Nifty 500 matches “xyz”.'),
  ).toBeVisible()
  await expect(rows(page)).toHaveCount(0)
  await expect(page.getByText('No trade today')).toHaveCount(0)

  await search(page).fill('')
  await expect(rows(page)).toHaveCount(10)
})

test('the holding time is kept after a reload', async ({ page }) => {
  await openApp(page)
  const holding = page.getByRole('radiogroup', { name: 'Holding time' })
  await expect(holding.getByRole('radio', { name: '4 weeks' })).toBeChecked()
  await holding.getByRole('radio', { name: '1 week', exact: true }).check()
  await expect(
    holding.getByRole('radio', { name: '1 week', exact: true }),
  ).toBeChecked()
  // The screen changes at once, the stored setting a moment later.
  await expect.poll(() => storedSetting(page, 'hold')).toBe(5)

  await page.reload()
  await expect(heading(page, 'Today')).toBeVisible()
  await expect(
    page
      .getByRole('radiogroup', { name: 'Holding time' })
      .getByRole('radio', { name: '1 week', exact: true }),
  ).toBeChecked()
  await expect(rows(page)).toHaveCount(10)
})

test('a list from an earlier session says that prices have moved', async ({
  page,
}) => {
  await openApp(page, { now: '2027-01-12T12:00:00+01:00' })
  await expect(
    page.getByText(
      'This list is from Mon 11 Jan. Prices have moved, so do not buy from it.',
    ),
  ).toBeVisible()
  await expect(rows(page)).toHaveCount(10)
})

test('a row opens the stock', async ({ page }, testInfo) => {
  await openApp(page)
  if (testInfo.project.name === 'iphone-webkit') {
    // Two screens: the stock replaces the list and has a Back button.
    await row(page, 'Alfa Industries').click()
    await expect(heading(page, 'Alfa Industries')).toBeVisible()
    await expect(heading(page, 'Today')).toBeHidden()
    // The list stays in the page, hidden, so only visible texts count.
    await expect(
      page.getByText('49%', { exact: true }).filter({ visible: true }),
    ).toHaveCount(1)
    await expect(
      page.getByText('par is 46%').filter({ visible: true }),
    ).toHaveCount(1)
    await page.getByRole('button', { name: 'Back' }).click()
    await expect(heading(page, 'Today')).toBeVisible()
    await expect(rows(page)).toHaveCount(10)
    return
  }

  // Desktop: the keyboard moves through the list, and the stock opens beside it.
  // The heading shows before the list has loaded, so wait for the rows.
  await expect(rows(page)).toHaveCount(10)
  await page.keyboard.press('/')
  await expect(search(page)).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(rows(page).nth(0)).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(rows(page).nth(1)).toBeFocused()
  await page.keyboard.press('Enter')

  await expect(page).toHaveURL(/\/stock\/BETA$/)
  await expect(heading(page, 'Beta Textiles')).toBeVisible()
  await expect(heading(page, 'Today')).toBeVisible()
  await expect(rows(page)).toHaveCount(10)
  await expect(row(page, 'Beta Textiles')).toHaveAttribute(
    'aria-current',
    'page',
  )
  const list = await stockList(page).boundingBox()
  const stock = await heading(page, 'Beta Textiles').boundingBox()
  expect(stock!.x).toBeGreaterThanOrEqual(list!.x + list!.width)
  await expect(page.getByRole('button', { name: 'Back' })).toBeHidden()

  // Up from the first row returns to search, and `/` is typed while in a field.
  await rows(page).nth(0).focus()
  await page.keyboard.press('ArrowUp')
  await expect(search(page)).toBeFocused()
  await page.keyboard.press('/')
  await expect(search(page)).toHaveValue('/')
})
