import { expect, type Page } from '@playwright/test'

// Locators and flows shared by the specs.

export const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { name, level: 1 })

/** The first screen of the app: the lock on a new device, Today after. */
export const firstScreen = (page: Page) =>
  heading(page, /^(Today|Unlock Above Par)$/)

/**
 * The key takes 600,000 rounds to derive, on purpose. With many browsers
 * doing it at once that can take longer than the usual 5 seconds.
 */
export const UNLOCK_TIMEOUT = 20_000

/** Opens Today, unlocking this device first if it is locked. */
export async function unlock(page: Page, passphrase = 'above-par-example') {
  await page.goto('./')
  await expect(firstScreen(page)).toBeVisible()
  if (await heading(page, 'Unlock Above Par').isVisible()) {
    await page.getByLabel('Passphrase').fill(passphrase)
    await page.getByRole('button', { name: 'Unlock' }).click()
  }
  await expect(heading(page, 'Today')).toBeVisible({ timeout: UNLOCK_TIMEOUT })
}

/** Monday 11 Jan 2027, after the example list was published. */
export const EXAMPLE_NOW = '2027-01-11T14:00:00+01:00'

/**
 * Opens the app at a fixed time and unlocks it with the example passphrase.
 * The clock must be fixed before the first page loads.
 */
export async function openApp(
  page: Page,
  options: { now?: string; onboarded?: boolean } = {},
) {
  await page.clock.setFixedTime(new Date(options.now ?? EXAMPLE_NOW))
  await unlock(page)
}

/**
 * Removes the share sheet, so a saved backup is a plain download. WebKit may
 * otherwise open the share sheet, which a test cannot close.
 */
export async function downloadOnly(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {
      value: undefined,
      configurable: true,
    })
  })
}

/** Every screen of Phase 0: its address and its heading. */
export const SCREENS: readonly (readonly [string, string])[] = [
  ['./', 'Today'],
  ['trades', 'Trades'],
  ['portfolio', 'Portfolio'],
  ['record', 'Track record'],
  ['more', 'More'],
  ['more/costs', 'Costs'],
  ['more/account', 'Account'],
  ['more/data', 'Data'],
  ['more/about', 'About'],
]
