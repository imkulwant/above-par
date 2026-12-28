import { expect, test, type Page } from '@playwright/test'
import { downloadOnly, firstScreen, heading, openApp } from './helpers.ts'

const TABS = [
  { link: 'Today', title: 'Today' },
  { link: 'Trades', title: 'Trades' },
  { link: 'Portfolio', title: 'Portfolio' },
  { link: 'Record', title: 'Track record' },
  { link: 'More', title: 'More' },
]

const ADDRESSES = [
  './',
  'trades',
  'portfolio',
  'record',
  'more',
  'more/costs',
  'more/account',
  'more/data',
  'more/about',
]

const visibleNav = (page: Page) =>
  page.getByRole('navigation', { name: 'Main' }).locator('visible=true')

test('every tab opens its screen and is marked as the open one', async ({
  page,
}) => {
  await openApp(page)
  const nav = visibleNav(page)
  for (const { link, title } of TABS) {
    await nav.getByRole('link', { name: link }).click()
    await expect(heading(page, title)).toBeVisible()
    await expect(nav.getByRole('link', { name: link })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await expect(nav.locator('[aria-current="page"]')).toHaveCount(1)
  }
})

test('the navigation is at the bottom on iPhone and at the left on desktop', async ({
  page,
}, testInfo) => {
  await page.goto('./')
  await expect(firstScreen(page)).toBeVisible()
  const box = await visibleNav(page).boundingBox()
  const viewport = page.viewportSize()
  expect(box).not.toBeNull()
  expect(viewport).not.toBeNull()
  if (testInfo.project.name === 'iphone-webkit') {
    expect(Math.round(box!.y + box!.height)).toBe(viewport!.height)
    expect(Math.round(box!.width)).toBe(viewport!.width)
  } else {
    expect(Math.round(box!.x)).toBe(0)
    expect(Math.round(box!.width)).toBe(224)
  }
})

test('the tab bar shows below 1024 px and the sidebar from 1024 px', async ({
  page,
}) => {
  const nav = page.getByRole('navigation', { name: 'Main' })
  await page.setViewportSize({ width: 1023, height: 800 })
  await page.goto('./')
  await expect(firstScreen(page)).toBeVisible()
  await expect(nav.locator('visible=true')).toHaveCount(1)
  await expect(page.getByTestId('tab-bar')).toBeVisible()
  await expect(page.getByTestId('sidebar')).toBeHidden()

  await page.setViewportSize({ width: 1024, height: 800 })
  await expect(nav.locator('visible=true')).toHaveCount(1)
  await expect(page.getByTestId('sidebar')).toBeVisible()
  await expect(page.getByTestId('tab-bar')).toBeHidden()
})

test('no screen scrolls sideways at 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openApp(page)
  for (const address of ADDRESSES) {
    await page.goto(address)
    await expect(page.locator('h1')).toBeVisible()
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      address,
    ).toBe(390)
  }
})

test('More links to the settings pages, and Data saves a backup', async ({
  page,
}) => {
  await downloadOnly(page)
  await openApp(page)
  await page.goto('more')
  await expect(heading(page, 'More')).toBeVisible()
  for (const [link, title] of [
    ['Costs', 'Costs'],
    ['Account', 'Account'],
    ['About', 'About'],
    ['Data', 'Data'],
  ] as const) {
    await page.getByRole('main').getByRole('link', { name: link }).click()
    await expect(heading(page, title)).toBeVisible()
    if (title !== 'Data')
      await page.getByRole('button', { name: 'Back' }).click()
  }

  await expect(page.getByText('Never backed up')).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save backup' }).click()
  expect((await download).suggestedFilename()).toMatch(
    /^above-par-\d{4}-\d{2}-\d{2}\.json$/,
  )
  await expect(page.getByText('Backup saved.')).toBeVisible()
})

test('an unknown address shows Not found', async ({ page }) => {
  await page.goto('nothing')
  await expect(heading(page, 'Not found')).toBeVisible()
})
