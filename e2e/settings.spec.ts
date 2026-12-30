import { expect, test, type Page } from '@playwright/test'
import { firstScreen, heading } from './helpers.ts'

const SAVED_AT = Date.UTC(2026, 11, 26, 12)

/** A backup that holds nothing but the time it was saved. */
const ONLY_LAST_BACKUP = JSON.stringify({
  format: 'above-par-backup',
  schemaVersion: 1,
  exportedAt: SAVED_AT,
  appVersion: '0.1.0',
  data: {
    settings: [{ key: 'lastBackupAt', value: SAVED_AT, updatedAt: SAVED_AT }],
  },
})

const chooseBackup = (page: Page, text: string) =>
  page.getByLabel('Backup file').setInputFiles({
    name: 'above-par-2026-12-26.json',
    mimeType: 'application/json',
    buffer: Buffer.from(text),
  })

test('a restored backup without user data is not taken for lost data after a reload', async ({
  page,
}) => {
  await page.goto('more/data')
  await chooseBackup(page, ONLY_LAST_BACKUP)
  const sheet = page.getByRole('dialog', { name: 'Import backup' })
  await expect(sheet).toContainText('0 trades, 0 holdings, 0 watched stocks')
  await sheet.getByRole('radio', { name: 'Replace everything here' }).check()
  await sheet.getByRole('button', { name: 'Continue' }).click()
  await page
    .getByRole('dialog', { name: 'Replace everything?' })
    .getByRole('button', { name: 'Replace', exact: true })
    .click()
  await expect(page.getByText('Backup restored')).toBeVisible()

  // The file held one setting but nothing of Kul's, so the device does not
  // remember holding data, and the next launch opens normally.
  await page.reload()
  await expect(heading(page, 'Data')).toBeVisible()
  await expect(page.getByText('Your data is missing')).toHaveCount(0)
  await expect(page.getByText(/^Last backup 26 Dec 2026$/)).toBeVisible()
})

test('a merged backup without user data leaves a new device as it was', async ({
  page,
}) => {
  await page.goto('more/data')
  await chooseBackup(page, ONLY_LAST_BACKUP)
  const sheet = page.getByRole('dialog', { name: 'Import backup' })
  await expect(
    sheet.getByRole('radio', { name: 'Add to what is here' }),
  ).toBeChecked()
  await sheet.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText(/^Merged:/)).toBeVisible()
  expect(
    await page.evaluate(() => localStorage.getItem('par.hadData')),
  ).toBeNull()
  await page.goto('./')
  await expect(firstScreen(page)).toBeVisible()
})

test('lost data offers a restore, and can be left behind on purpose', async ({
  page,
}) => {
  await page.goto('more/data')
  await expect(heading(page, 'Data')).toBeVisible()
  await page.evaluate(() => localStorage.setItem('par.hadData', '1'))
  await page.reload()
  await expect(
    page.getByRole('heading', { name: 'Your data is missing' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Start with no data' }).click()
  await expect(heading(page, 'Data')).toBeVisible()
  await page.reload()
  await expect(heading(page, 'Data')).toBeVisible()
})
