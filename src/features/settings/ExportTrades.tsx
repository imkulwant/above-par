import { useState } from 'react'
import { tradesFileName } from '../../data/backup/export'
import { listTrades } from '../../data/repositories/trades'
import { tradesCsv } from '../../domain/csv'
import { saveFile } from '../../platform/share'
import { Button } from '../../ui/Button'

/**
 * Every trade as a table for a spreadsheet. Like the backup, a refused share
 * keeps the file and asks for a fresh tap.
 */
export function ExportTrades() {
  const [pending, setPending] = useState<File | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function exportCsv() {
    setBusy(true)
    setMessage(null)
    try {
      const now = Date.now()
      const file =
        pending ??
        new File([tradesCsv(await listTrades())], tradesFileName(now), {
          type: 'text/csv',
        })
      const result = await saveFile(file)
      if (result === 'blocked') {
        setPending(file)
        setMessage('The file is ready. Tap Save file to choose where it goes.')
        return
      }
      setPending(null)
      if (result !== 'cancelled') setMessage('Trades exported.')
    } catch {
      setMessage('The trades could not be exported.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      aria-labelledby="export-heading"
      className="flex flex-col gap-3 rounded-card bg-surface p-4"
    >
      <h2 id="export-heading" className="text-sm text-muted">
        Export
      </h2>
      <p className="text-muted">
        Your trades as a table for a spreadsheet, with costs and results. It is
        not a backup: it cannot be opened here again.
      </p>
      <Button
        variant="secondary"
        disabled={busy}
        onClick={() => void exportCsv()}
      >
        {pending ? 'Save file' : 'Export trades (CSV)'}
      </Button>
      {message && (
        <p role="status" className="text-center text-muted">
          {message}
        </p>
      )}
    </section>
  )
}
