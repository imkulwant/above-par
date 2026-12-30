import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import {
  alfaTrade,
  heading,
  openApp,
  seedStore,
  seedTrades,
} from './helpers.ts'

// Announced result dates of what Kul owns or watches. In the example list of
// Mon 11 Jan only ALFA has one, on Wed 13 Jan. The later list of Fri 15 Jan,
// in `.data-later/` (npm run example), is an evening on which the NSE's
// calendar could not be read.

// A service worker would answer from its cache before the route below.
test.use({ serviceWorkers: 'block' })

const FRIDAY = '2027-01-15T14:00:00+01:00'
const LATER = new URL('../.data-later/', import.meta.url)
const STARRED = Date.parse('2027-01-10T12:00:00Z')

const calendar = (page: Page) =>
  page.getByRole('region', { name: 'Result dates' })

async function openPortfolio(page: Page) {
  await page.goto('portfolio')
  await expect(heading(page, 'Portfolio')).toBeVisible()
  return calendar(page)
}

test('an open trade in ALFA lists its announced date', async ({ page }) => {
  await openApp(page)
  await seedTrades(page, [alfaTrade('alfa-trade')])
  const results = await openPortfolio(page)
  await expect(results).toContainText('Alfa Industries')
  await expect(results).toContainText('Results on Wed 13 Jan')
})

test('a starred stock is listed the same way', async ({ page }) => {
  await openApp(page)
  await seedStore(page, 'watchlist', [{ symbol: 'ALFA', updatedAt: STARRED }])
  const results = await openPortfolio(page)
  await expect(results).toContainText('Alfa Industries')
  await expect(results).toContainText('Results on Wed 13 Jan')
})

test('a stock neither owned nor watched is not listed', async ({ page }) => {
  await openApp(page)
  await seedStore(page, 'watchlist', [{ symbol: 'BETA', updatedAt: STARRED }])
  const results = await openPortfolio(page)
  await expect(results).toContainText('No date announced yet')
  await expect(results).not.toContainText('Alfa Industries')
})

test('when the calendar could not be read, no date is claimed to be missing', async ({
  page,
}) => {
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
  await openApp(page, { now: FRIDAY })
  await seedStore(page, 'watchlist', [{ symbol: 'ALFA', updatedAt: STARRED }])
  const results = await openPortfolio(page)
  await expect(results).toContainText('Result dates unavailable')
  await expect(results).not.toContainText('No date announced yet')

  await page.goto('stock/ALFA')
  await expect(heading(page, 'Alfa Industries')).toBeVisible()
  await page.getByRole('tab', { name: 'Company' }).click()
  const panel = page.getByRole('tabpanel', { name: 'Company' })
  await expect(panel.getByText('Result dates unavailable')).toBeVisible()
  await expect(panel.getByText('No date announced yet')).toHaveCount(0)
})

test('the Company tab names the announced date', async ({ page }) => {
  await openApp(page)
  await page.goto('stock/ALFA')
  await expect(heading(page, 'Alfa Industries')).toBeVisible()
  await page.getByRole('tab', { name: 'Company' }).click()
  const panel = page.getByRole('tabpanel', { name: 'Company' })
  await expect(panel.getByText('Results on Wed 13 Jan')).toBeVisible()
  await page.goto('stock/BETA')
  await expect(heading(page, 'Beta Textiles')).toBeVisible()
  await page.getByRole('tab', { name: 'Company' }).click()
  await expect(
    page
      .getByRole('tabpanel', { name: 'Company' })
      .getByText('No date announced yet'),
  ).toBeVisible()
})
