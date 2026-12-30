// When to remind Kul to save a backup. The same rule as in learn-swedish.
import type { EpochMs } from './types.ts'

/** Changes left unsaved for longer than this make a backup overdue. */
export const BACKUP_OVERDUE_DAYS = 14

const DAY_MS = 86_400_000

/**
 * A backup is overdue when the oldest change not in any backup is more than
 * 14 days old. Nothing unsaved means nothing to remind of, however long ago
 * the last backup was.
 */
export function backupOverdue(options: {
  /** The oldest change after the last backup, or null with none. */
  oldestUnsavedAt: EpochMs | null
  now: EpochMs
}): boolean {
  const { oldestUnsavedAt, now } = options
  return (
    oldestUnsavedAt !== null &&
    now - oldestUnsavedAt > BACKUP_OVERDUE_DAYS * DAY_MS
  )
}
