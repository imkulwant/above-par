import { useState, type FormEvent } from 'react'
import { dataClient } from '../../data/dataFiles/client'
import { Button } from '../../ui/Button'
import { Screen } from '../../ui/Screen'
import { Switch } from '../../ui/Switch'

const MESSAGES = {
  wrong: 'This passphrase does not open the data. Check it and try again.',
  offline: 'No connection. Connect once to unlock this device.',
  no_data: 'No data has been published yet.',
} as const

/**
 * Asks for the passphrase once per device. Only a key that cannot be read
 * back is kept, so the passphrase itself is never stored.
 */
export function UnlockScreen({
  changed,
  onUnlocked,
}: {
  /** The passphrase was changed on the server since this device unlocked. */
  changed: boolean
  onUnlocked: () => void
}) {
  const [passphrase, setPassphrase] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!passphrase.trim()) return
    setBusy(true)
    setError(null)
    try {
      const result = await dataClient.unlock(passphrase)
      if (result === 'ok') onUnlocked()
      else setError(MESSAGES[result])
    } catch {
      setError('The device could not store the key. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen title="Unlock Above Par">
      <form
        onSubmit={(event) => void submit(event)}
        className="flex max-w-md flex-col gap-4 rounded-card bg-surface p-4"
      >
        {changed && (
          <p role="status" className="font-semibold">
            The passphrase was changed. Enter the new one. Your trades and
            settings are still here.
          </p>
        )}
        <p className="text-muted">
          The passphrase opens the encrypted prices and plans. You enter it once
          on this device.
        </p>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Passphrase</span>
          <input
            type={show ? 'text' : 'password'}
            autoComplete="current-password"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={passphrase}
            onChange={(event) => setPassphrase(event.target.value)}
            className="tap-target rounded-control border border-border bg-bg px-3 text-text"
          />
        </label>
        <Switch label="Show" checked={show} onChange={setShow} />
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
        <Button type="submit" disabled={busy} aria-busy={busy}>
          Unlock
        </Button>
      </form>
    </Screen>
  )
}
