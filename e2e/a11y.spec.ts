import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { alfaTrade, heading, openApp, SCREENS, seedTrades } from './helpers.ts'

// Screens fade in for 150 ms. A scan during the fade sees low contrast, so
// these checks run with motion reduced, which turns the fade off.
test.use({ reducedMotion: 'reduce' })

/** Every route of the master plan: its address and its heading. */
const ROUTES: readonly (readonly [string, string])[] = [
  ...SCREENS,
  ['stock/ALFA', 'Alfa Industries'],
  ['watchlist', 'Today'],
  ['trades/open', 'Alfa Industries'],
]

/** Words the spec never uses about a chance. */
const PROMISES = /\b(safe|sure|guaranteed|winner)\b/i

async function scan(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
}

/** No promise in the visible text, and no button that seems to trade. */
async function checkWords(page: Page) {
  await expect(page.locator('body')).not.toContainText(PROMISES, {
    useInnerText: true,
  })
  await expect(page.getByRole('button', { name: /^(Buy|Sell)/ })).toHaveCount(0)
}

async function useTheme(page: Page, theme: 'dark' | 'light') {
  await page.addInitScript(
    (value) => localStorage.setItem('par.theme', value),
    theme,
  )
}

for (const [theme, name] of [
  ['dark', 'Night'],
  ['light', 'Day'],
] as const) {
  for (const [path, title] of ROUTES) {
    test(`${path} has no automatically detectable accessibility problems in ${name}`, async ({
      page,
    }) => {
      await useTheme(page, theme)
      await openApp(page)
      await seedTrades(page, [alfaTrade('open')])
      await page.goto(path)
      await expect(heading(page, title)).toBeVisible()
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
      await scan(page)
      await checkWords(page)
    })
  }

  test(`the open sheets have no automatically detectable accessibility problems in ${name}`, async ({
    page,
  }) => {
    await useTheme(page, theme)
    await openApp(page)
    await page.goto('stock/ALFA')
    await page.getByRole('button', { name: 'I bought this' }).click()
    await expect(
      page.getByRole('dialog', { name: 'I bought this' }),
    ).toBeVisible()
    await scan(page)
    await checkWords(page)
    await page.keyboard.press('Escape')

    await seedTrades(page, [alfaTrade('open')])
    await page.goto('trades')
    await page
      .getByRole('article', { name: 'Alfa Industries' })
      .getByRole('button', { name: 'I sold this' })
      .click()
    await expect(
      page.getByRole('dialog', { name: 'I sold this' }),
    ).toBeVisible()
    await scan(page)
    await checkWords(page)
  })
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

// The phone width, with three checks on every route.
test.describe('at 390 px', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  /** Opens every route in turn and runs `check` on each. */
  async function everyRoute(page: Page, check: () => Promise<void>) {
    await openApp(page)
    await seedTrades(page, [alfaTrade('open')])
    for (const [path, title] of ROUTES) {
      await page.goto(path)
      await expect(heading(page, title)).toBeVisible()
      await check()
    }
  }

  test('no screen scrolls sideways with text at 200%', async ({ page }) => {
    await everyRoute(page, async () => {
      const wider = await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%'
        return [document.documentElement, ...document.querySelectorAll('main')]
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => el.tagName)
      })
      expect(wider, page.url()).toEqual([])
    })
  })

  test('every button and link outside running text is at least 44 px high', async ({
    page,
  }) => {
    await everyRoute(page, async () => {
      const small = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('button, a[href]')]
          .filter((el) => el.offsetParent !== null && !el.closest('p'))
          .filter((el) => el.getBoundingClientRect().height < 43.5)
          .map((el) => el.getAttribute('aria-label') ?? el.textContent?.trim()),
      )
      expect(small, page.url()).toEqual([])
    })
  })

  test('with motion reduced, nothing moves', async ({ page }) => {
    // The fade between screens, the sheets and the switch of the lock.
    await page.goto('./')
    await expect(heading(page, 'Unlock Above Par')).toBeVisible()
    await page.getByRole('switch', { name: 'Show' }).click()
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0)

    await everyRoute(page, async () => {
      expect(
        await page.evaluate(() => document.getAnimations().length),
        page.url(),
      ).toBe(0)
    })
    await page.goto('stock/ALFA')
    await page.getByRole('button', { name: 'I bought this' }).click()
    await expect(
      page.getByRole('dialog', { name: 'I bought this' }),
    ).toBeVisible()
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0)
  })
})
