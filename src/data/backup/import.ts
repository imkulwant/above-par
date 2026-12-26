import { db } from '../db'
import type { Backup } from './schema'

export interface BackupSummary {
  settings: number
  exportedAt: number
  appVersion: string
}

/** What a file holds, shown before anything is written. */
export function summariseBackup(backup: Backup): BackupSummary {
  return {
    settings: backup.data.settings.length,
    exportedAt: backup.exportedAt,
    appVersion: backup.appVersion,
  }
}

/**
 * Adds a backup to what is stored. For a setting in both, the newer one wins,
 * and a tie keeps the stored one. The time of the last backup is never taken
 * from the file. One transaction: if any write fails, nothing changes.
 * Returns how many records were written.
 */
export async function mergeBackup(backup: Backup): Promise<number> {
  return db.transaction('rw', [db.settings], async () => {
    // This device's own last backup stays: another device's backup says
    // nothing about what was saved here.
    const incoming = backup.data.settings.filter(
      (s) => s.key !== 'lastBackupAt',
    )
    const stored = await db.settings.bulkGet(incoming.map((s) => s.key))
    const newer = incoming.filter(
      (s, i) => !stored[i] || s.updatedAt > stored[i]!.updatedAt,
    )
    await db.settings.bulkPut(newer)
    return newer.length
  })
}

/** Swaps everything a backup holds for its contents, in one transaction. */
export async function replaceWithBackup(backup: Backup): Promise<void> {
  await db.transaction('rw', [db.settings], async () => {
    await db.settings.clear()
    await db.settings.bulkPut(backup.data.settings)
  })
}
