import { expect, test, type Page } from '@playwright/test'
import { heading, openApp } from './helpers.ts'

const EMPTY = 'Enter a number. Use 0 if your broker does not charge this.'
const FIELDS = [
  'Commission, % of the amount',
  'Fixed commission per order',
  'Commission per share',
  'Lowest commission per order',
  'Highest commission per order',
  'Tax on the commission, %',
  'Taxes and charges when buying, % of the amount',
  'Taxes and charges when selling, % of the amount',
  'Fixed charge per sale',
  'Currency exchange, % each way',
  'Spread, % each way',
  'Custody fee, % per year',
]

const field = (page: Page, label: string) =>
  page.getByRole('textbox', { name: label, exact: true })

test('first use asks for costs, account and holding time, once', async ({
  page,
}) => {
  await openApp(page, { onboarded: false })
  await expect(heading(page, 'What does your broker charge?')).toBeVisible()
  for (const label of FIELDS) await expect(field(page, label)).toHaveValue('')
  await expect(page.getByRole('radiogroup', { name: /Currency/ })).toBeVisible()

  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText(EMPTY)).toHaveCount(12)
  await expect(field(page, FIELDS[0]!)).toBeFocused()
  await expect(heading(page, 'What does your broker charge?')).toBeVisible()

  await page
    .getByRole('button', { name: "Fill in India's standard charges" })
    .click()
  await expect(field(page, 'Tax on the commission, %')).toHaveValue('18')
  await expect(
    field(page, 'Taxes and charges when buying, % of the amount'),
  ).toHaveValue('0.1187')
  await expect(
    field(page, 'Taxes and charges when selling, % of the amount'),
  ).toHaveValue('0.1037')
  await expect(field(page, 'Fixed charge per sale')).toHaveValue('15.34')
  await expect(
    page.getByText('Checked on 26 Dec 2026. You can change them.'),
  ).toBeVisible()
  await expect(field(page, FIELDS[0]!)).toHaveValue('')

  await page.getByRole('button', { name: 'Set empty fields to 0' }).click()
  await expect(field(page, FIELDS[0]!)).toHaveValue('0')
  await expect(
    field(page, 'Taxes and charges when buying, % of the amount'),
  ).toHaveValue('0.1187')

  await field(page, FIELDS[0]!).fill('0,25')
  await page.getByRole('button', { name: 'Continue' }).click()

  await expect(heading(page, 'How much money do you trade with?')).toBeVisible()
  await expect(page.getByRole('radio', { name: 'Rupees' })).toBeChecked()
  await page.getByRole('textbox', { name: 'Amount' }).fill('500 000')
  await page.getByRole('button', { name: 'Continue' }).click()

  await expect(heading(page, 'How long do you want to hold?')).toBeVisible()
  for (const weeks of ['1 week', '2 weeks', '4 weeks', '8 weeks', '12 weeks'])
    await expect(
      page.getByRole('radio', { name: weeks, exact: true }),
    ).toBeVisible()
  await expect(page.getByRole('radio', { name: '4 weeks' })).toBeChecked()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(heading(page, 'Today')).toBeVisible()

  await page.reload()
  await expect(heading(page, 'Today')).toBeVisible()
  await page.goto('more/costs')
  await expect(heading(page, 'Costs')).toBeVisible()
  await expect(field(page, FIELDS[0]!)).toHaveValue('0.25')
  await field(page, FIELDS[0]!).fill('0')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('status').getByText('Saved.')).toBeVisible()
  await page.reload()
  await expect(field(page, FIELDS[0]!)).toHaveValue('0')
})

test('the account page keeps the amount and the limits', async ({ page }) => {
  await openApp(page)
  await page.goto('more/account')
  await expect(heading(page, 'Account')).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Amount' })).toHaveValue(
    '500000',
  )
  await expect(
    page.getByRole('textbox', { name: 'Largest loss per trade, %' }),
  ).toHaveValue('1')
  await page
    .getByRole('textbox', { name: 'Largest loss per trade, %' })
    .fill('0,5')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('status').getByText('Saved.')).toBeVisible()
  await page.reload()
  await expect(
    page.getByRole('textbox', { name: 'Largest loss per trade, %' }),
  ).toHaveValue('0.5')
})
