import { expect, test } from '@playwright/test'
import { downloadOnly, openApp, SCREENS } from './helpers.ts'

// The app makes no request to any other site: no analytics, fonts or CDNs.
// Every request goes to the page's own origin.
test('no request leaves the app’s own origin, on any screen', async ({
  page,
  context,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin
  const elsewhere: string[] = []
  // The context also sees what the service worker fetches by itself.
  context.on('request', (request) => {
    const url = new URL(request.url())
    if (url.protocol === 'blob:' || url.protocol === 'data:') return
    if (url.origin !== origin) elsewhere.push(request.url())
  })

  await downloadOnly(page)
  await openApp(page)
  await page.evaluate(() => navigator.serviceWorker.ready)
  for (const [path] of SCREENS) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  }
  // Saving a backup too.
  await page.goto('more/data')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save backup' }).click()
  await download

  expect(elsewhere).toEqual([])
})

test('no request leaves the app’s own origin while a trade and a holding are entered', async ({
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
  await page.goto('stock/ALFA')
  await page.getByRole('button', { name: 'I bought this' }).click()
  await page
    .getByRole('dialog', { name: 'I bought this' })
    .getByRole('button', { name: 'Save as ordered' })
    .click()
  await expect(
    page.getByRole('article', { name: 'Alfa Industries' }),
  ).toBeVisible()

  await page.goto('portfolio')
  await page.getByRole('button', { name: 'Add a holding' }).click()
  const sheet = page.getByRole('dialog', { name: 'Add a holding' })
  await sheet.getByLabel('Name or symbol').fill('Index fund')
  await sheet.getByLabel('Number').fill('10')
  await sheet.getByLabel('Average price').fill('100')
  await sheet.getByLabel('Purchase date').fill('2026-06-01')
  await sheet.getByLabel('Price now').fill('110')
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('row', { name: /Index fund/ })).toBeVisible()

  expect(elsewhere).toEqual([])
})
