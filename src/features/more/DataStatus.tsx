import { useState } from 'react'
import { Link } from 'react-router'
import { dataClient } from '../../data/dataFiles/client'
import { formatDay } from '../../domain/format'
import type { Latest } from '../../domain/contract'
import { Button } from '../../ui/Button'
import { Loading } from '../../ui/Loading'
import { useAsync } from '../../ui/useAsync'

async function loadStatus() {
  const access = await dataClient.access()
  if (access !== 'open') return { access } as const
  return { access, latest: await dataClient.latest() } as const
}

/** What was published last, and which checks ran. Chances come with par, on Today. */
export function DataStatus() {
  const [version, setVersion] = useState(0)
  const [note, setNote] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const state = useAsync(loadStatus, String(version))

  async function check() {
    setChecking(true)
    setNote(null)
    const changed = await dataClient.refresh()
    setNote(changed ? 'New data loaded.' : 'No new data.')
    setVersion((v) => v + 1)
    setChecking(false)
  }

  return (
    <section
      aria-labelledby="data-status-heading"
      className="flex flex-col gap-3 rounded-card bg-surface p-4"
    >
      <h2 id="data-status-heading" className="text-sm text-muted">
        Published data
      </h2>
      {state.status === 'loading' && <Loading />}
      {state.status === 'error' && (
        <p className="text-danger">The data could not be read.</p>
      )}
      {state.status === 'ready' &&
        (state.value.access === 'open' ? (
          <>
            <LatestView result={state.value.latest} />
            <Button
              variant="secondary"
              disabled={checking}
              onClick={() => void check()}
            >
              Check for new data
            </Button>
            {note && (
              <p role="status" className="text-center text-muted">
                {note}
              </p>
            )}
          </>
        ) : (
          <>
            <p className="text-lg font-semibold">
              {state.value.access === 'no_key'
                ? 'This device is locked.'
                : 'The passphrase was changed. Enter the new one. Your trades and settings are still here.'}
            </p>
            <Link
              to="/"
              className="tap-target inline-flex items-center self-start font-semibold text-accent-fg"
            >
              Unlock
            </Link>
          </>
        ))}
    </section>
  )
}

function LatestView({
  result,
}: {
  result: Awaited<ReturnType<typeof dataClient.latest>>
}) {
  switch (result.status) {
    case 'ready':
      return <Published latest={result.value} saved={result.saved} />
    case 'missing':
      return <p>No data has been published yet.</p>
    case 'offline':
      return <p>No connection, and no saved copy of the data yet.</p>
    case 'locked':
      return <p>This device is locked.</p>
    case 'error':
      return <p className="text-danger">{result.message}</p>
  }
}

function Published({ latest, saved }: { latest: Latest; saved: boolean }) {
  const market = latest.markets.NSE
  // A stock without a price tonight is in `failed`, even if its older row is still listed.
  const published = latest.scanned - latest.failed.length
  return (
    <>
      <p className="text-lg font-semibold">
        Prices from {formatDay(market.signalDate)}
      </p>
      {saved && (
        <p className="text-warning">
          The newest data could not be loaded. This is the last saved copy.
        </p>
      )}
      <ul className="flex flex-col gap-1">
        <li>
          {published} of {latest.scanned} stocks
        </li>
        <li className={latest.checkedWithExchange ? '' : 'text-muted'}>
          {latest.checkedWithExchange
            ? 'Checked with the NSE daily file'
            : 'Not checked with the NSE daily file'}
        </li>
        <li className={latest.resultsChecked ? '' : 'text-muted'}>
          {latest.resultsChecked
            ? 'Result dates read'
            : 'Result dates could not be read'}
        </li>
      </ul>
    </>
  )
}
