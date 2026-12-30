import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { alfaTrade, heading, openApp, SCREENS, seedTrades } from './helpers.ts'

// Screens fade in for 150 ms. A scan during the fade sees low contrast, so
// these checks run with motion reduced, which turns the fade off.
test.use({ reducedMotion: 'reduce' })

for (const [theme, name] of [
  ['dark', 'Night'],
  ['light', 'Day'],
] as const) {
  for (const [path, title] of SCREENS) {
    test(`${title} has no automatically detectable accessibility problems in ${name}`, async ({
      page,
    }) => {
      await page.addInitScript(
        (value) => localStorage.setItem('par.theme', value),
        theme,
      )
      await openApp(page)
      await page.goto(path)
      await expect(heading(page, title)).toBeVisible()
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
      const { violations } = await new AxeBuilder({ page }).analyze()
      expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
    })
  }
}

test('Today with every row and the stale notice has no automatically detectable accessibility problems', async ({
  page,
}) => {
  await openApp(page, { now: '2027-01-12T12:00:00+01:00' })
  await page.getByRole('button', { name: 'Show all' }).click()
  await expect(
    page.getByRole('list', { name: 'Stocks' }).getByRole('link'),
  ).toHaveCount(12)
  await expect(page.getByText(/Prices have moved/)).toBeVisible()
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
})

for (const theme of ['dark', 'light'] as const) {
  test(`the plan of ALFA has no automatically detectable accessibility problems in ${theme}`, async ({
    page,
  }) => {
    await page.addInitScript(
      (value) => localStorage.setItem('par.theme', value),
      theme,
    )
    await openApp(page)
    await page.goto('stock/ALFA')
    await expect(heading(page, 'Alfa Industries')).toBeVisible()
    await expect(
      page.getByRole('img', { name: /^Price of Alfa Industries/ }),
    ).toBeVisible()
    const { violations } = await new AxeBuilder({ page }).analyze()
    expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
  })
}

test('Trades and one trade have no automatically detectable accessibility problems', async ({
  page,
}) => {
  await openApp(page)
  await page.goto('trades')
  await seedTrades(page, [
    // Day 2 on 11 Jan: the standing order is due.
    alfaTrade('due', {
      plan: { signalDate: '2027-01-07', entryDate: '2027-01-08' },
      fill: 1001.7,
      fillDate: '2027-01-08',
      exitsSetAt: null,
    }),
    alfaTrade('sold', {
      kind: 'real',
      status: 'closed',
      exit: 1075,
      exitDate: '2027-01-15',
      exitReason: 'target',
      fxAtSell: 0.114,
    }),
  ])
  await expect(page.getByRole('article')).toHaveCount(2)
  let { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])

  await page
    .getByRole('region', { name: 'Real money' })
    .getByRole('link', { name: 'Alfa Industries' })
    .click()
  await expect(page.getByRole('textbox', { name: 'Notes' })).toBeVisible()
  ;({ violations } = await new AxeBuilder({ page }).analyze())
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
})

test('the company facts of ALFA have no automatically detectable accessibility problems', async ({
  page,
}) => {
  await openApp(page)
  await page.goto('stock/ALFA')
  await expect(heading(page, 'Alfa Industries')).toBeVisible()
  await page.getByRole('tab', { name: 'Company' }).click()
  await expect(
    page
      .getByRole('tabpanel', { name: 'Company' })
      .getByRole('heading', { name: 'Valuation' }),
  ).toBeVisible()
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
})
