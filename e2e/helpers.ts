import type { Page } from '@playwright/test'

// Locators and flows shared by the specs.

export const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { name, level: 1 })

/** The first screen of the app. Phase 1 adds the lock, Phase 5 the welcome. */
export const firstScreen = (page: Page) => heading(page, /^Today$/)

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
