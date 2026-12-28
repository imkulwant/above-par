import { expect, test, type Page } from '@playwright/test'
import { firstScreen, heading, openApp } from './helpers.ts'

// Screens fade in for 150 ms, which axe sees as low contrast.
test.use({ reducedMotion: 'reduce' })

const NIGHT_BG = 'rgb(20, 38, 56)' // #142638
const DAY_BG = 'rgb(243, 246, 249)' // #f3f6f9
const BLUE = 'rgb(108, 196, 255)' // #6cc4ff

const pageColour = (page: Page) =>
  page.locator('html').evaluate((el) => getComputedStyle(el).backgroundColor)

async function saveButtonColour(page: Page) {
  await page.goto('more/data')
  const button = page.getByRole('button', { name: 'Save backup' })
  await expect(button).toBeVisible()
  return button.evaluate((el) => getComputedStyle(el).backgroundColor)
}

async function choose(page: Page, name: string) {
  await page.goto('more')
  await expect(heading(page, 'More')).toBeVisible()
  await page
    .getByRole('region', { name: 'Appearance' })
    .getByRole('radio', { name: new RegExp(`^${name}`) })
    .check()
}

test('a new install is Night, on #142638 with blue #6cc4ff buttons', async ({
  page,
}) => {
  await page.goto('./')
  await expect(firstScreen(page)).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  expect(await pageColour(page)).toBe(NIGHT_BG)
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
    'content',
    '#142638',
  )
  expect(await saveButtonColour(page)).toBe(BLUE)
})

test('Day and Night are chosen in More and kept across a reload', async ({
  page,
}) => {
  await openApp(page)
  await choose(page, 'Day')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  expect(await pageColour(page)).toBe(DAY_BG)

  await page.reload()
  await expect(heading(page, 'More')).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await expect(page.getByRole('radio', { name: /^Day/ })).toBeChecked()

  // The buttons keep their blue in Day mode.
  expect(await saveButtonColour(page)).toBe(BLUE)

  await choose(page, 'Night')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  expect(await pageColour(page)).toBe(NIGHT_BG)
})

test('"Match my device" follows the device, also while the app is open', async ({
  page,
}) => {
  await openApp(page)
  await page.emulateMedia({ colorScheme: 'light' })
  await choose(page, 'Match my device')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')

  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  expect(await pageColour(page)).toBe(NIGHT_BG)
})

test('a stored value that is not a choice shows Night', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('par.theme', 'purple'))
  await page.goto('./')
  await expect(firstScreen(page)).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})
