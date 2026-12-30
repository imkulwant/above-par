import { toLocalDate } from '../../domain/dates'
import { db } from '../db'
import { BACKUP_FORMAT, BACKUP_SCHEMA_VERSION, type Backup } from './schema'

/**
 * Everything a backup holds, as one object, read in one transaction. The data
 * key in `keys` is never part of it. The file records itself as the last
 * backup, so a device restored from it does not ask for a backup at once.
 */
export async function buildBackup(
  appVersion: string,
  now: number = Date.now(),
): Promise<Backup> {
  const data = await db.transaction(
    'r',
    [db.trades, db.holdings, db.watchlist, db.settings],
    async () => ({
      trades: await db.trades.toArray(),
      holdings: await db.holdings.toArray(),
      watchlist: await db.watchlist.toArray(),
      settings: [
        ...(await db.settings.toArray()).filter(
          (s) => s.key !== 'lastBackupAt',
        ),
        { key: 'lastBackupAt', value: now, updatedAt: now },
      ],
    }),
  )
  return {
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: now,
    appVersion,
    data,
  }
}

export const serializeBackup = (backup: Backup): string =>
  JSON.stringify(backup)

/** `above-par-2026-12-26.json`, dated on the device's clock. */
export function backupFileName(now: number = Date.now()): string {
  return `above-par-${toLocalDate(now)}.json`
}

/** `above-par-trades-2026-12-26.csv`, dated on the device's clock. */
export function tradesFileName(now: number = Date.now()): string {
  return `above-par-trades-${toLocalDate(now)}.csv`
}
