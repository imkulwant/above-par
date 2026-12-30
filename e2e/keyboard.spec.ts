import { expect, test, type Page } from '@playwright/test'
import { heading, openApp, storedTrades } from './helpers.ts'

// The Mac without a mouse: from Today to a stock with `/`, the arrows and
// Enter, then a paper trade recorded and its sheet closed with the keyboard.

test.skip(
  ({ isMobile }) => isMobile,
  'The keyboard is for the desktop projects.',
)

/** The focused element shows a focus ring, on itself or on its label. */
async function expectFocusVisible(page: Page) {
  const shown = await page.evaluate(() => {
    const element = document.activeElement
    if (!(element instanceof HTMLElement) || element === document.body)
      return false
    if (!element.matches(':focus-visible')) return false
    return [element, element.parentElement].some((node) => {
      if (!node) return false
      const style = getComputedStyle(node)
      return (
        (style.outlineStyle !== 'none' &&
          Number.parseFloat(style.outlineWidth) > 0) ||
        style.boxShadow !== 'none'
      )
    })
  })
  expect(shown).toBe(true)
}

/**
 * Presses Tab until `name` has focus, checking the ring at every stop. Like
 * Safari, WebKit moves to buttons and links only with Option-Tab.
 */
async function tabTo(page: Page, name: string, browserName: string) {
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press(tab)
    await expectFocusVisible(page)
    const label = await page.evaluate(
      () =>
        document.activeElement?.getAttribute('aria-label') ??
        document.activeElement?.textContent?.trim() ??
        '',
    )
    if (label === name) return
  }
  throw new Error(`Tab never reached ${name}`)
}

test('a paper trade recorded with the keyboard only', async ({
  page,
  browserName,
}) => {
  await openApp(page)
  const rows = page.getByRole('list', { name: 'Stocks' }).getByRole('link')
  await expect(rows.first()).toBeVisible()

  await page.keyboard.press('/')
  await expect(page.getByRole('searchbox')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(rows.nth(0)).toBeFocused()
  await expectFocusVisible(page)
  await page.keyboard.press('Enter')
  await expect(heading(page, 'Alfa Industries')).toBeVisible()

  // Closing the sheet gives focus back to the button that opened it.
  await tabTo(page, 'I bought this', browserName)
  const opener = page.getByRole('button', { name: 'I bought this' })
  await page.keyboard.press('Enter')
  const sheet = page.getByRole('dialog', { name: 'I bought this' })
  await expect(sheet).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
  await expect(opener).toBeFocused()
  await expectFocusVisible(page)

  // Paper is chosen already: save it.
  await page.keyboard.press('Enter')
  await expect(sheet).toBeVisible()
  await tabTo(page, 'Save as ordered', browserName)
  await page.keyboard.press('Enter')
  await expect(heading(page, 'Trades')).toBeVisible()
  const [saved] = await storedTrades(page)
  expect(saved).toMatchObject({ kind: 'paper', status: 'ordered' })
})
