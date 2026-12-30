import { db } from '../db'
import type { Backup } from './schema'

export interface BackupSummary {
  trades: number
  holdings: number
  watched: number
  settings: number
  exportedAt: number
  appVersion: string
}

/** What a file holds, shown before anything is written. */
export function summariseBackup(backup: Backup): BackupSummary {
  const { trades, holdings, watchlist, settings } = backup.data
  return {
    trades: trades.length,
    holdings: holdings.length,
    watched: watchlist.length,
    settings: settings.length,
    exportedAt: backup.exportedAt,
    appVersion: backup.appVersion,
  }
}

/** The records of `incoming` that are new here, or newer than the stored copy. */
function newer<T extends { updatedAt: number }>(
  incoming: T[],
  stored: (T | undefined)[],
): T[] {
  return incoming.filter(
    (row, i) => !stored[i] || row.updatedAt > stored[i]!.updatedAt,
  )
}

const TABLES = () => [db.trades, db.holdings, db.watchlist, db.settings]

/**
 * Adds a backup to what is stored. For a record in both, the newer one wins,
 * and a tie keeps the stored one. Nothing is deleted. The time of the last
 * backup is never taken from the file. One transaction: if any write fails,
 * nothing changes. Returns how many records were written.
 */
export async function mergeBackup(backup: Backup): Promise<number> {
  const { trades, holdings, watchlist, settings } = backup.data
  return db.transaction('rw', TABLES(), async () => {
    // This device's own last backup stays: another device's backup says
    // nothing about what was saved here.
    const incoming = settings.filter((s) => s.key !== 'lastBackupAt')
    const writes = [
      newer(trades, await db.trades.bulkGet(trades.map((t) => t.id))),
      newer(holdings, await db.holdings.bulkGet(holdings.map((h) => h.id))),
      newer(
        watchlist,
        await db.watchlist.bulkGet(watchlist.map((w) => w.symbol)),
      ),
      newer(incoming, await db.settings.bulkGet(incoming.map((s) => s.key))),
    ] as const
    await db.trades.bulkPut(writes[0])
    await db.holdings.bulkPut(writes[1])
    await db.watchlist.bulkPut(writes[2])
    await db.settings.bulkPut(writes[3])
    return writes.reduce((total, rows) => total + rows.length, 0)
  })
}

/**
 * Swaps everything a backup holds for its contents, in one transaction. The
 * data key is not in a backup and stays.
 */
export async function replaceWithBackup(backup: Backup): Promise<void> {
  const { trades, holdings, watchlist, settings } = backup.data
  await db.transaction('rw', TABLES(), async () => {
    await Promise.all(TABLES().map((table) => table.clear()))
    await db.trades.bulkPut(trades)
    await db.holdings.bulkPut(holdings)
    await db.watchlist.bulkPut(watchlist)
    await db.settings.bulkPut(settings)
  })
}
