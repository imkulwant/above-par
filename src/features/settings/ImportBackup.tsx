import { useRef, useState } from 'react'
import {
  mergeBackup,
  replaceWithBackup,
  summariseBackup,
  type BackupSummary,
} from '../../data/backup/import'
import {
  MAX_BACKUP_BYTES,
  parseBackup,
  type Backup,
} from '../../data/backup/schema'
import { hasUserData } from '../../data/repositories/database'
import { toLocalDate } from '../../domain/dates'
import { formatDayWithYear } from '../../domain/format'
import { dataMarker } from '../../platform/dataMarker'
import { Button } from '../../ui/Button'
import { Choice } from '../../ui/Choice'
import { Dialog } from '../../ui/Dialog'
import { Sheet } from '../../ui/Sheet'
import { useToast } from '../../ui/Toast'
import { SaveBackupButton } from './SaveBackupButton'

type Mode = 'merge' | 'replace'

const MODES = [
  { value: 'merge', label: 'Add to what is here' },
  { value: 'replace', label: 'Replace everything here' },
] as const

const count = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`

/** "3 trades, 2 holdings, 4 watched stocks" */
function contents(summary: BackupSummary): string {
  return [
    count(summary.trades, 'trade', 'trades'),
    count(summary.holdings, 'holding', 'holdings'),
    count(summary.watched, 'watched stock', 'watched stocks'),
  ].join(', ')
}

export interface ImportBackupProps {
  /** Called after a merge or replace succeeded. */
  onImported?: () => void
  /** Label of the button that picks the file. */
  label?: string
}

/**
 * Pick a backup file, look at what is in it, then merge or replace. The file
 * is checked completely before the preview, and nothing is written until a
 * button is tapped.
 */
export function ImportBackup({
  onImported,
  label = 'Import backup',
}: ImportBackupProps) {
  const toast = useToast()
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [backup, setBackup] = useState<Backup | null>(null)
  const [confirmReplace, setConfirmReplace] = useState(false)
  const [mode, setMode] = useState<Mode>('merge')
  const [busy, setBusy] = useState(false)

  const summary = backup ? summariseBackup(backup) : null

  async function choose(file: File | undefined) {
    if (!file) return
    setError(null)
    if (file.size > MAX_BACKUP_BYTES) {
      setError('This file is too large to be a backup. Nothing was changed.')
      return
    }
    let text: string
    try {
      text = await file.text()
    } catch {
      setError('The file could not be read. Nothing was changed.')
      return
    }
    const result = parseBackup(text)
    if (!result.ok) {
      setError(`${result.error} Nothing was changed.`)
      return
    }
    setMode('merge')
    setBackup(result.backup)
  }

  function close() {
    setBackup(null)
    setConfirmReplace(false)
  }

  async function apply(mode: Mode) {
    if (!backup) return
    setBusy(true)
    try {
      if (mode === 'merge') {
        const written = await mergeBackup(backup)
        toast.show({ message: `Merged: ${written} records added or updated` })
      } else {
        await replaceWithBackup(backup)
        toast.show({ message: 'Backup restored' })
      }
      // The marker says "this device held user data". It follows what is
      // stored now, not what the file held: a file with only settings leaves
      // nothing of Kul's, and an empty device after that is not a loss.
      if (await hasUserData()) dataMarker.mark()
      else if (mode === 'replace') dataMarker.clear()
      close()
      onImported?.()
    } catch (caught) {
      close()
      setError(
        `The backup could not be applied, and nothing was changed (${
          caught instanceof Error ? caught.message : 'unknown error'
        }).`,
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Button variant="secondary" onClick={() => input.current?.click()}>
        {label}
      </Button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        aria-label="Backup file"
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          void choose(event.target.files?.[0])
          // The same file can then be chosen again.
          event.target.value = ''
        }}
      />
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}

      <Sheet open={summary !== null} onClose={close} title="Import backup">
        {summary && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <p className="text-lg font-semibold">{contents(summary)}</p>
              <p className="text-muted">
                With {count(summary.settings, 'setting', 'settings')}. Saved{' '}
                {formatDayWithYear(toLocalDate(summary.exportedAt))} by version{' '}
                {summary.appVersion}.
              </p>
            </div>
            <Choice
              label="What to do"
              options={MODES}
              value={mode}
              onChange={setMode}
            />
            <p className="-mt-2 text-sm text-muted">
              {mode === 'merge'
                ? 'Keeps both. For a record in both, the newer change wins.'
                : 'Everything here is deleted, and the backup takes its place.'}
            </p>
            <Button
              disabled={busy}
              onClick={() =>
                mode === 'merge' ? void apply('merge') : setConfirmReplace(true)
              }
            >
              Continue
            </Button>
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
          </div>
        )}
      </Sheet>

      <Dialog
        open={confirmReplace}
        onClose={() => setConfirmReplace(false)}
        title="Replace everything?"
      >
        <p className="mb-4 text-muted">
          Everything a backup holds is deleted from this device, and the backup
          takes its place. Save a copy of what is here first if you may want it
          back.
        </p>
        <div className="flex flex-col gap-2">
          <SaveBackupButton label="Save a copy first" variant="secondary" />
          <Button
            variant="danger"
            disabled={busy}
            onClick={() => void apply('replace')}
          >
            Replace
          </Button>
          <Button variant="ghost" onClick={() => setConfirmReplace(false)}>
            Cancel
          </Button>
        </div>
      </Dialog>
    </>
  )
}
