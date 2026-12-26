import { expect, test } from '@playwright/test'
import { downloadOnly, firstScreen, SCREENS } from './helpers.ts'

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
  await page.goto('./')
  await expect(firstScreen(page)).toBeVisible()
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
