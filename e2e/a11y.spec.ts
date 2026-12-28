import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { heading, openApp, SCREENS } from './helpers.ts'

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
