import { useLiveQuery } from 'dexie-react-hooks'
import { oldestChangeSince } from '../../data/repositories/database'
import { getSetting } from '../../data/repositories/settings'
import { backupOverdue } from '../../domain/backupReminder'
import { SaveBackupButton } from '../settings/SaveBackupButton'

/** Asks for a backup once a change has gone unsaved for two weeks. */
export function BackupReminder() {
  const overdue = useLiveQuery(async () =>
    backupOverdue({
      oldestUnsavedAt: await oldestChangeSince(
        await getSetting('lastBackupAt'),
      ),
      now: Date.now(),
    }),
  )
  if (!overdue) return null
  return (
    <section
      aria-label="Backup reminder"
      className="flex flex-col gap-2 rounded-card border border-warning bg-surface p-4"
    >
      <p className="font-semibold">Time for a backup</p>
      <p className="text-sm text-muted">
        Your trades, holdings and stars are only on this device.
      </p>
      <SaveBackupButton variant="secondary" />
    </section>
  )
}
