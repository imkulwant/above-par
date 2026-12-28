import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { downloadOnly, heading, openApp, UNLOCK_TIMEOUT } from './helpers.ts'

const lockHeading = (page: Page) => heading(page, 'Unlock Above Par')

async function openData(page: Page) {
  await page.goto('more/data')
  await expect(heading(page, 'Data')).toBeVisible()
}

test('a new device asks for the passphrase once', async ({ page }) => {
  await page.goto('./')
  await expect(lockHeading(page)).toBeVisible()
  await expect(page.getByLabel('Passphrase')).toBeVisible()
  await expect(
    page.getByText('You enter it once on this device.'),
  ).toBeVisible()
})

test('a wrong passphrase is refused and stays in the field', async ({
  page,
}) => {
  await page.goto('./')
  await page.getByLabel('Passphrase').fill('not-the-right-passphrase')
  await page.getByRole('button', { name: 'Unlock' }).click()
  await expect(
    page.getByText(
      'This passphrase does not open the data. Check it and try again.',
    ),
  ).toBeVisible({ timeout: UNLOCK_TIMEOUT })
  await expect(page.getByLabel('Passphrase')).toHaveValue(
    'not-the-right-passphrase',
  )
  await expect(lockHeading(page)).toBeVisible()
})

test('the right passphrase opens Today, also after a reload', async ({
  page,
}) => {
  await openApp(page)
  await page.reload()
  await expect(heading(page, 'Today')).toBeVisible()
  await expect(lockHeading(page)).toHaveCount(0)
})

test('the passphrase can be shown while typing', async ({ page }) => {
  await page.goto('./')
  const field = page.getByLabel('Passphrase')
  await expect(field).toHaveAttribute('type', 'password')
  await expect(field).toHaveAttribute('autocomplete', 'current-password')
  await page.getByRole('switch', { name: 'Show' }).click()
  await expect(field).toHaveAttribute('type', 'text')
})

test('Data shows what was published, and no chance', async ({ page }) => {
  await openApp(page)
  await openData(page)
  await expect(page.getByText('Prices from Mon 11 Jan')).toBeVisible()
  await expect(page.getByText('12 of 12 stocks')).toBeVisible()
  await expect(page.getByText('Checked with the NSE daily file')).toBeVisible()
  await expect(page.getByText('Result dates read')).toBeVisible()
  await expect(page.getByRole('main')).not.toContainText('%')
  await page.getByRole('button', { name: 'Check for new data' }).click()
  await expect(page.getByText('12 of 12 stocks')).toBeVisible()
})

test('the data still shows offline after it was seen once', async ({
  page,
  context,
}) => {
  await openApp(page)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await openData(page)
  await expect(page.getByText('12 of 12 stocks')).toBeVisible()

  await context.setOffline(true)
  await page.reload()
  await expect(heading(page, 'Data')).toBeVisible()
  await expect(page.getByText('12 of 12 stocks')).toBeVisible()
})

test('locking asks first, keeps the backup, and returns to the lock', async ({
  page,
}) => {
  await downloadOnly(page)
  await openApp(page)
  await openData(page)
  await page.getByRole('button', { name: 'Lock this device' }).click()
  const dialog = page.getByRole('dialog', { name: 'Lock this device?' })
  await expect(dialog).toContainText('Your trades and settings stay.')
  await dialog.getByRole('button', { name: 'Lock', exact: true }).click()
  await expect(lockHeading(page)).toBeVisible()

  await openData(page)
  await expect(page.getByText('This device is locked.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save backup' })).toBeVisible()
  await page.goto('trades')
  await expect(lockHeading(page)).toBeVisible()
})

for (const [theme, name] of [
  ['dark', 'Night'],
  ['light', 'Day'],
] as const) {
  test.describe(`in ${name}`, () => {
    test.use({ reducedMotion: 'reduce' })
    test.beforeEach(async ({ page }) => {
      await page.addInitScript(
        (value) => localStorage.setItem('par.theme', value),
        theme,
      )
    })

    test('the unlock screen has no detectable accessibility problems', async ({
      page,
    }) => {
      await page.goto('./')
      await expect(lockHeading(page)).toBeVisible()
      await page.getByLabel('Passphrase').fill('not-the-right-passphrase')
      await page.getByRole('button', { name: 'Unlock' }).click()
      await expect(page.getByRole('alert')).toBeVisible({
        timeout: UNLOCK_TIMEOUT,
      })
      const { violations } = await new AxeBuilder({ page }).analyze()
      expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
    })

    test('the data page has no detectable accessibility problems', async ({
      page,
    }) => {
      await openApp(page)
      await openData(page)
      await expect(page.getByText('12 of 12 stocks')).toBeVisible()
      const { violations } = await new AxeBuilder({ page }).analyze()
      expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
    })
  })
}
