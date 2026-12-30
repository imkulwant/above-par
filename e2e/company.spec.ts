import { expect, test, type Locator, type Page } from '@playwright/test'
import { heading, openApp } from './helpers.ts'

// The example companies of Task 7.7. From 1024 px the list stays beside the
// stock, so checks stay in the panel.

// A service worker would fetch the company file past the route below.
test.use({ serviceWorkers: 'block' })

const SENTENCE =
  'This describes the company. It does not predict the next few weeks.'
const GRADE = /^(Price|Growth|Profitability|Health|Overall): [A-E]$/

const companyPanel = (page: Page) =>
  page.getByRole('tabpanel', { name: 'Company' })

/** The row of one figure: its label, its value and its period. */
const figure = (panel: Locator, label: string) =>
  panel.getByRole('row').filter({
    has: panel.page().getByRole('rowheader', { name: label, exact: true }),
  })

async function openCompany(page: Page, symbol: string, name: string) {
  await page.goto(`stock/${symbol}`)
  await expect(heading(page, name)).toBeVisible()
  await page.getByRole('tab', { name: 'Company' }).click()
  return companyPanel(page)
}

test('ALFA: six groups, each figure with its period, and the date of the file', async ({
  page,
}) => {
  await openApp(page)
  const panel = await openCompany(page, 'ALFA', 'Alfa Industries')
  for (const title of [
    'Size',
    'Results',
    'Growth',
    'Margins',
    'Health',
    'Valuation',
  ])
    await expect(
      panel.getByRole('heading', { name: title, exact: true }),
    ).toBeVisible()
  const revenue = figure(panel, 'Revenue')
  await expect(revenue).toContainText('₹87,305 crore')
  await expect(revenue).toContainText('Year to 31 Mar 2026')
  await expect(panel.getByText('Figures from 8 Jan 2027')).toBeVisible()
})

test('grades are letters in words, with the group and the fixed sentence', async ({
  page,
}) => {
  await openApp(page)
  const panel = await openCompany(page, 'ALFA', 'Alfa Industries')
  await expect(panel.getByText('Price: B', { exact: true })).toBeVisible()
  await expect(panel.getByText('Overall: B', { exact: true })).toBeVisible()
  await expect(panel.getByText('Compared with Capital Goods')).toBeVisible()
  await expect(panel.getByText(SENTENCE)).toBeVisible()
})

test('no grade appears on Today, Plan or What-if', async ({ page }) => {
  await openApp(page)
  await expect(heading(page, 'Today')).toBeVisible()
  await expect(page.getByText(GRADE)).toHaveCount(0)
  await page.goto('stock/ALFA')
  await expect(heading(page, 'Alfa Industries')).toBeVisible()
  for (const tab of ['Plan', 'What-if']) {
    await page.getByRole('tab', { name: tab }).click()
    await expect(page.getByRole('tabpanel', { name: tab })).toBeVisible()
    await expect(page.getByText(GRADE)).toHaveCount(0)
    await expect(page.getByText(SENTENCE)).toHaveCount(0)
  }
})

test('a loss, negative equity, an insurer and dollars say so', async ({
  page,
}) => {
  await openApp(page)
  let panel = await openCompany(page, 'BETA', 'Beta Textiles')
  await expect(figure(panel, 'Price to earnings')).toContainText('No profit')

  panel = await openCompany(page, 'GAMMA', 'Gamma Power')
  await expect(panel.getByText('Negative equity', { exact: true })).toHaveCount(
    3,
  )

  panel = await openCompany(page, 'EPSILON', 'Epsilon Insurance')
  await expect(
    panel.getByText('Health: Not enough data', { exact: true }),
  ).toBeVisible()
  await expect(panel.getByText(SENTENCE)).toBeVisible()

  panel = await openCompany(page, 'ZETA', 'Zeta Motors')
  await expect(
    panel.getByText('Reported in US dollars and converted to rupees.'),
  ).toBeVisible()
})

test('a company with almost nothing, and a stock without a row', async ({
  page,
}) => {
  await openApp(page)
  let panel = await openCompany(page, 'ETA', 'Eta Pharma')
  await expect(figure(panel, 'Revenue')).toContainText('Not available')
  await expect(
    panel.getByText('Overall: Not enough data', { exact: true }),
  ).toBeVisible()

  panel = await openCompany(page, 'THETA', 'Theta Cement')
  await expect(
    panel.getByText('No company facts for this stock yet.'),
  ).toBeVisible()
  await expect(panel.getByText(SENTENCE)).toHaveCount(0)
})

test('when the company file cannot be loaded, the tab says so and Plan still works', async ({
  page,
}) => {
  await page.route('**/data/companies.*.bin', (route) =>
    route.fulfill({ status: 404 }),
  )
  await openApp(page)
  const panel = await openCompany(page, 'ALFA', 'Alfa Industries')
  await expect(
    panel.getByText('The company facts could not be loaded.'),
  ).toBeVisible()
  await page.getByRole('tab', { name: 'Plan' }).click()
  await expect(
    page
      .getByRole('tabpanel', { name: 'Plan' })
      .getByRole('region', { name: 'Chance of a profit' }),
  ).toBeVisible()
})
