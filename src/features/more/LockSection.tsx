import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { dataClient } from '../../data/dataFiles/client'
import { Button } from '../../ui/Button'
import { Dialog } from '../../ui/Dialog'

/** Removes the data key from this device. Trades and settings are not touched. */
export function LockSection() {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [unlocked, setUnlocked] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    void dataClient.access().then((access) => {
      if (!cancelled) setUnlocked(access !== 'no_key')
    })
    return () => {
      cancelled = true
    }
  }, [])

  if (!unlocked) return null

  async function lock() {
    setBusy(true)
    await dataClient.lock()
    setBusy(false)
    setOpen(false)
    void navigate('/')
  }

  return (
    <section
      aria-labelledby="lock-heading"
      className="flex flex-col gap-3 rounded-card bg-surface p-4"
    >
      <h2 id="lock-heading" className="text-sm text-muted">
        Lock
      </h2>
      <p className="text-muted">
        Locking removes the key from this device. You need the passphrase to see
        the data again.
      </p>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Lock this device
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Lock this device?"
      >
        <p className="mb-4 text-muted">Your trades and settings stay.</p>
        <div className="flex flex-col gap-2">
          <Button variant="danger" disabled={busy} onClick={() => void lock()}>
            Lock
          </Button>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
        </div>
      </Dialog>
    </section>
  )
}
