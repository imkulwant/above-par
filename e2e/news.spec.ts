import { expect, test, type Page } from '@playwright/test'
import { heading, openApp } from './helpers.ts'

// The two example headlines of ALFA from Task 7.7. A headline is a link to
// the site it comes from; the app itself never fetches it.

async function openNews(page: Page, symbol: string, name: string) {
  await page.goto(`stock/${symbol}`)
  await expect(heading(page, name)).toBeVisible()
  await page.getByRole('tab', { name: 'News' }).click()
  return page.getByRole('tabpanel', { name: 'News' })
}

test('ALFA lists two headlines with source and day, each opening a new tab', async ({
  page,
}) => {
  await openApp(page)
  const panel = await openNews(page, 'ALFA', 'Alfa Industries')
  const links = panel.getByRole('link')
  await expect(links).toHaveCount(2)
  await expect(links.nth(0)).toHaveText('Alfa Industries wins a turbine order')
  // Shown as plain text: the & is a character, not markup.
  await expect(links.nth(1)).toHaveText(
    'Alfa Industries & its board to consider results on 13 January',
  )
  for (const link of await links.all()) {
    await expect(link).toHaveAttribute('target', '_blank')
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    await expect(link).toHaveAttribute('href', /^https:\/\//)
  }
  await expect(panel.getByText('finance.yahoo.com · Mon 11 Jan')).toBeVisible()
  await expect(panel.getByText('example.com · Fri 8 Jan')).toBeVisible()
})

test('BETA has no recent headlines', async ({ page }) => {
  await openApp(page)
  const panel = await openNews(page, 'BETA', 'Beta Textiles')
  await expect(panel.getByText('No recent headlines')).toBeVisible()
  await expect(panel.getByRole('link')).toHaveCount(0)
})

test('opening the tab sends no request to another site', async ({
  page,
  context,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin
  const elsewhere: string[] = []
  context.on('request', (request) => {
    const url = new URL(request.url())
    if (url.protocol === 'blob:' || url.protocol === 'data:') return
    if (url.origin !== origin) elsewhere.push(request.url())
  })
  await openApp(page)
  const panel = await openNews(page, 'ALFA', 'Alfa Industries')
  await expect(panel.getByRole('link')).toHaveCount(2)
  expect(elsewhere).toEqual([])
})
