import { expect, test, type Page } from '@playwright/test'
import { heading, openApp } from './helpers.ts'

// The example data of Task 5.7, with the costs and account openApp enters.
// From 1024 px the list stays beside the stock, so checks stay in the panel.

const planPanel = (page: Page) => page.getByRole('tabpanel', { name: 'Plan' })

async function openStock(page: Page, symbol: string, name: string) {
  await openApp(page)
  await page.goto(`stock/${symbol}`)
  await expect(heading(page, name)).toBeVisible()
}

test('the plan of ALFA: chance, bar, words, shares and costs', async ({
  page,
}) => {
  await openStock(page, 'ALFA', 'Alfa Industries')
  const plan = planPanel(page)
  await expect(page.getByRole('tab', { name: 'Plan' })).toHaveAttribute(
    'aria-selected',
    'true',
  )

  const chance = plan.getByRole('region', { name: 'Chance of a profit' })
  await expect(chance).toContainText('49%')
  await expect(chance).toContainText('par is 46%')
  await expect(chance).toContainText('between 48% and 50%')
  await expect(chance).toContainText('Above par')

  for (const part of ['Target 36%', 'Last day 25%', 'Stop 40%'])
    await expect(plan.getByText(part, { exact: true })).toBeVisible()

  await expect(
    plan.getByText(
      'Buy at ₹1,012.50 or less on Tue 12 Jan. Sell at ₹950.00 if it falls, at ₹1,075.00 if it rises, and otherwise on Tue 9 Feb.',
    ),
  ).toBeVisible()

  const shares = plan.getByRole('region', { name: 'Shares' })
  await expect(shares).toContainText('77 shares')
  await expect(shares).toContainText('₹77,963')
  await expect(shares).toContainText(
    'A bad overnight gap can lose more than this.',
  )

  for (const text of [
    'To buy ₹93',
    'To sell ₹96',
    '₹189, or 21 kr',
    'Break-even ₹1,015.00',
    'If the target is reached +₹4,619, or 523 kr',
    'If the stop is reached −₹4,996, or 566 kr',
    'On average +₹293, or 33 kr (+0.08R)',
  ])
    await expect(plan).toContainText(text)
  await expect(plan).not.toContainText('Custody')
  await expect(plan).toContainText('Daily price limit 20%')

  const chart = plan.getByRole('img', {
    name: 'Price of Alfa Industries, last 120 sessions',
  })
  await expect(chart).toBeVisible()
  for (const line of ['Highest price', 'Stop', 'Target'])
    await expect(chart.getByText(line)).toHaveCount(1)
})

test('a negative average says so', async ({ page }) => {
  await openStock(page, 'LAMBDA', 'Lambda Finance')
  await expect(
    planPanel(page).getByText(
      'At your costs, trades like this lose 0.04R on average.',
    ),
  ).toBeVisible()
})

test('one share above a limit gives 0 shares, with the figures for one share', async ({
  page,
}) => {
  await openStock(page, 'MU', 'Mu Tyres')
  const shares = planPanel(page).getByRole('region', { name: 'Shares' })
  await expect(shares).toContainText('0 shares')
  await expect(shares).toContainText(
    'One share is above your largest loss per trade. The chance and cost are for one share.',
  )
})

test('a stock without a daily price limit says so', async ({ page }) => {
  await openStock(page, 'BETA', 'Beta Textiles')
  await expect(planPanel(page)).toContainText('No fixed daily price limit')
})

test('a stock that is not in the list says so', async ({ page }) => {
  await openApp(page)
  await page.goto('stock/NOPE')
  await expect(page.getByText("NOPE is not in today's list.")).toBeVisible()
})
