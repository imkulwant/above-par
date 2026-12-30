import { db } from '../db'
import { getSetting } from './settings'

/** Opens the database, so a broken storage is found before the first screen. */
export async function openDatabase(): Promise<void> {
  await db.open()
}

/**
 * Whether this device holds anything of Kul's: a trade, a holding, a watched
 * stock, or a finished welcome. Losing any of it later means data was lost.
 */
export async function hasUserData(): Promise<boolean> {
  for (const name of ['trades', 'holdings', 'watchlist']) {
    if ((await db.table(name).count()) > 0) return true
  }
  return getSetting('onboarded')
}

/**
 * The earliest change after `at` in trades, holdings and the watchlist, or
 * null when nothing changed since. With `at` null, every record counts.
 */
export async function oldestChangeSince(
  at: number | null,
): Promise<number | null> {
  let oldest: number | null = null
  for (const table of [db.trades, db.holdings, db.watchlist]) {
    const rows: { updatedAt: number }[] = await table.toArray()
    for (const { updatedAt } of rows)
      if (
        (at === null || updatedAt > at) &&
        (oldest === null || updatedAt < oldest)
      )
        oldest = updatedAt
  }
  return oldest
}
