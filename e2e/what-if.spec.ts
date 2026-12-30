import { expect, test, type Page } from '@playwright/test'
import { heading, openApp } from './helpers.ts'

// The example data of Task 5.7, with the costs and account openApp enters.
// From 1024 px the list stays beside the stock, so checks stay in the panel.

const panel = (page: Page) => page.getByRole('tabpanel', { name: 'What-if' })
const chance = (page: Page) =>
  panel(page).getByRole('region', { name: 'Chance of a profit' })
const costs = (page: Page) =>
  panel(page).getByRole('region', { name: 'Costs', exact: true })
const amount = (page: Page) =>
  panel(page).getByRole('textbox', { name: 'Amount', exact: true })

async function openWhatIf(page: Page) {
  await page.getByRole('tab', { name: 'What-if' }).click()
  await expect(amount(page)).toBeVisible()
}

test('what-if changes amount, holding time and costs, and stores nothing', async ({
  page,
}) => {
  await openApp(page)
  await page.goto('stock/ALFA')
  await expect(heading(page, 'Alfa Industries')).toBeVisible()
  await openWhatIf(page)

  // It starts from the plan.
  await expect(amount(page)).toHaveValue('77963')
  await expect(panel(page)).toContainText('77 shares, ₹77,963')
  await expect(
    panel(page).getByRole('radio', { name: '4 weeks' }),
  ).toBeChecked()
  await expect(chance(page)).toContainText('49%')
  await expect(chance(page)).toContainText('par is 46%')
  await expect(costs(page)).toContainText('Break-even ₹1,015.00')
  await expect(panel(page)).toContainText('otherwise on Tue 9 Feb')
  await expect(panel(page)).toContainText(
    'The stop and target are fixed, because the chances are only tested for this rule.',
  )
  await expect(panel(page)).toContainText('Sell at ₹950.00 if it falls')
  await expect(panel(page)).toContainText('at ₹1,075.00 if it rises')

  await panel(page).getByRole('radio', { name: '1 week', exact: true }).check()
  await expect(panel(page)).toContainText('otherwise on Mon 18 Jan')
  await panel(page).getByRole('radio', { name: '4 weeks' }).check()

  await amount(page).fill('25 000')
  await expect(panel(page)).toContainText('24 shares, ₹24,300')
  await expect(costs(page)).toContainText('₹69')
  await expect(chance(page)).toContainText('49%')
  await expect(chance(page)).toContainText('par is 46%')

  await panel(page).getByRole('button', { name: 'Costs', exact: true }).click()
  await panel(page)
    .getByRole('textbox', { name: 'Commission, % of the amount', exact: true })
    .fill('0,5')
  await panel(page)
    .getByRole('textbox', { name: 'Highest commission per order', exact: true })
    .fill('50')
  await panel(page).getByRole('button', { name: 'Use these costs' }).click()
  await expect(costs(page)).toContainText('₹187')
  await expect(chance(page)).toContainText('47%')
  await expect(chance(page)).toContainText('par is 45%')
  await expect(chance(page)).toContainText(
    'At your costs, trades like this lose 0.03R on average.',
  )

  // One share, still at the costs of this tab: ₹7 to buy, ₹22 to sell.
  await amount(page).fill('500')
  await expect(panel(page)).toContainText('One share costs ₹1,012.50.')
  await expect(costs(page)).toContainText('In all ₹30')

  // Start again brings back the plan.
  await panel(page).getByRole('button', { name: 'Start again' }).click()
  await expect(amount(page)).toHaveValue('77963')
  await expect(costs(page)).toContainText('₹189')
  await expect(chance(page)).toContainText('49%')

  // So does leaving the tab and coming back.
  await amount(page).fill('25 000')
  await page.getByRole('tab', { name: 'Plan' }).click()
  await openWhatIf(page)
  await expect(amount(page)).toHaveValue('77963')

  // The saved costs are unchanged.
  await page.goto('more/costs')
  await expect(heading(page, 'Costs')).toBeVisible()
  await expect(
    page.getByRole('textbox', {
      name: 'Commission, % of the amount',
      exact: true,
    }),
  ).toHaveValue('0')
})
