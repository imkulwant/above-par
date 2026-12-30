import { expect, test } from '@playwright/test'
import {
  alfaTrade,
  downloadOnly,
  heading,
  openApp,
  seedTrades,
} from './helpers.ts'

// A service worker would answer from its cache before the routes below.
test.use({ serviceWorkers: 'block' })

test('a damaged trade breaks only Trades, and a backup can still be saved', async ({
  page,
}) => {
  await downloadOnly(page)
  await openApp(page)
  await seedTrades(page, [{ ...alfaTrade('damaged'), plan: null }])

  await page.goto('trades')
  await expect(page.getByText('Something went wrong')).toBeVisible()
  await expect(
    page.getByText(
      'Your trades and settings are still stored on this device.',
      {
        exact: false,
      },
    ),
  ).toBeVisible()

  // The navigation stays, and the other screens still work.
  await page.getByRole('link', { name: 'More' }).click()
  await expect(heading(page, 'More')).toBeVisible()
  await page.getByRole('link', { name: 'Data' }).click()
  await expect(heading(page, 'Data')).toBeVisible()
  const backup = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save backup' }).click()
  expect((await backup).suggestedFilename()).toMatch(/\.json$/)

  await page.getByRole('link', { name: 'Today' }).click()
  await expect(heading(page, 'Today')).toBeVisible()
  await expect(
    page.getByRole('link', { name: /Alfa Industries/ }).first(),
  ).toBeVisible()
})

test('a write the device refuses blocks the app with a way out', async ({
  page,
}) => {
  await openApp(page)
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = function () {
      throw new DOMException('The device is full.', 'QuotaExceededError')
    }
  })
  // Changing the holding time stores it.
  await page.getByRole('radio', { name: '1 week' }).check()
  const dialog = page.getByRole('dialog', {
    name: 'Could not save to this device',
  })
  await expect(dialog).toBeVisible()
  await expect(
    dialog.getByRole('button', { name: 'Export backup' }),
  ).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Reload' })).toBeVisible()
})

test('without prices the plan still shows, and Trades gives no advice', async ({
  page,
}) => {
  await page.route('**/data/prices.*.bin', (route) =>
    route.fulfill({ status: 200, body: Buffer.alloc(64, 7) }),
  )
  await openApp(page)
  await seedTrades(page, [alfaTrade('open')])

  await page.goto('stock/ALFA')
  await expect(heading(page, 'Alfa Industries')).toBeVisible()
  await expect(page.getByText('The chart could not be loaded.')).toBeVisible()
  await expect(
    page.getByRole('region', { name: 'Chance of a profit' }),
  ).toBeVisible()
  await expect(page.getByText(/^Buy at .* or less on /)).toBeVisible()
  await expect(
    page.getByRole('region', { name: 'Costs', exact: true }),
  ).toBeVisible()

  await page.goto('trades')
  await expect(heading(page, 'Trades')).toBeVisible()
  await expect(
    page.getByText('Prices could not be loaded, so there is no advice now.'),
  ).toBeVisible()
  await expect(page.getByText(/\bhold\b/i)).toHaveCount(0)
})

test('the first visit without a connection says so on the unlock screen', async ({
  page,
}) => {
  await page.goto('./')
  await expect(heading(page, 'Unlock Above Par')).toBeVisible()
  await page.context().setOffline(true)
  await page.getByLabel('Passphrase').fill('above-par-example')
  await page.getByRole('button', { name: 'Unlock' }).click()
  await expect(
    page.getByText('No connection. Connect once to unlock this device.'),
  ).toBeVisible()
  await expect(heading(page, 'Unlock Above Par')).toBeVisible()
})
