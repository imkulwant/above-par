import { expect, test, type Page } from '@playwright/test'
import { heading, openApp } from './helpers.ts'

// The example data of Task 5.7, with the costs and account openApp enters.

const watchlist = (page: Page) => page.getByRole('list', { name: 'Watchlist' })
const watchRow = (page: Page, name: string) =>
  watchlist(page)
    .getByRole('link')
    .filter({ has: page.getByText(name, { exact: true }) })

async function star(page: Page, symbol: string, name: string) {
  await page.goto(`stock/${symbol}`)
  await expect(heading(page, name)).toBeVisible()
  await page
    .getByRole('button', { name: `Add ${name} to the watchlist` })
    .click()
  await expect(
    page.getByRole('button', { name: `Remove ${name} from the watchlist` }),
  ).toBeVisible()
}

/** Writes a starred symbol straight into the database, as an older list may have left one. */
async function addToStoredWatchlist(page: Page, symbol: string) {
  await page.evaluate(
    (value) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('above-par')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const tx = db.transaction('watchlist', 'readwrite')
          tx.objectStore('watchlist').put({ symbol: value, updatedAt: 0 })
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onerror = () => reject(tx.error)
        }
      }),
    symbol,
  )
}

test('an empty watchlist says how to fill it', async ({ page }) => {
  await openApp(page)
  await page.goto('watchlist')
  await expect(heading(page, 'Today')).toBeVisible()
  await expect(
    page.getByText('Star a stock to follow its chance here.'),
  ).toBeVisible()
})

test('a starred stock is kept, with its chance, par and change', async ({
  page,
}) => {
  await openApp(page)
  await star(page, 'ALFA', 'Alfa Industries')
  await page.reload()
  await expect(
    page.getByRole('button', {
      name: 'Remove Alfa Industries from the watchlist',
    }),
  ).toBeVisible()

  await star(page, 'BETA', 'Beta Textiles')
  await page.goto('watchlist')
  await expect(watchlist(page).getByRole('link')).toHaveCount(2)
  const alfa = watchRow(page, 'Alfa Industries')
  await expect(alfa).toContainText('49%')
  await expect(alfa).toContainText('par is 46%')
  await expect(alfa).toContainText('+2 points since the last list')
  // BETA has no odds of the last list, so no change.
  await expect(watchRow(page, 'Beta Textiles')).not.toContainText(
    'since the last list',
  )

  // The star removes it again.
  await page.goto('stock/BETA')
  await page
    .getByRole('button', { name: 'Remove Beta Textiles from the watchlist' })
    .click()
  // The star changes once the removal is stored.
  await expect(
    page.getByRole('button', { name: 'Add Beta Textiles to the watchlist' }),
  ).toBeVisible()
  await page.goto('watchlist')
  await expect(watchlist(page).getByRole('link')).toHaveCount(1)
})

test('a starred stock that left the list can be removed', async ({ page }) => {
  await openApp(page)
  await addToStoredWatchlist(page, 'OLDCO')
  await page.goto('watchlist')
  const gone = page.getByRole('list', { name: "Not in today's list" })
  await expect(gone).toContainText('OLDCO')
  await expect(gone).toContainText("Not in today's list")
  await gone.getByRole('button', { name: 'Remove' }).click()
  await expect(
    page.getByText('Star a stock to follow its chance here.'),
  ).toBeVisible()
})
