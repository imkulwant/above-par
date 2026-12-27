import { useState } from 'react'
import { Link } from 'react-router'
import { dataClient } from '../../data/dataFiles/client'
import { formatPrice, formatWeekdayDay } from '../../domain/format'
import type { Probe } from '../../domain/contract'
import { Button } from '../../ui/Button'
import { Loading } from '../../ui/Loading'
import { useAsync } from '../../ui/useAsync'

const SOURCE_NAMES: Record<string, string> = {
  yahoo_prices: 'Yahoo prices',
  yahoo_fx: 'Yahoo exchange rate',
  yahoo_companies: 'Yahoo company figures',
  nse_prices: 'NSE daily file',
  nse_index: 'Nifty 500 list',
  nse_results: 'NSE results calendar',
}

async function loadStatus() {
  const access = await dataClient.access()
  if (access !== 'open') return { access } as const
  return { access, probe: await dataClient.probe() } as const
}

/** What was published last, and how each source answered. */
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
            <ProbeView result={state.value.probe} />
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
            <Link to="/" className="font-semibold text-accent-fg">
              Unlock
            </Link>
          </>
        ))}
    </section>
  )
}

function ProbeView({
  result,
}: {
  result: Awaited<ReturnType<typeof dataClient.probe>>
}) {
  switch (result.status) {
    case 'ready':
      return <ProbeTable probe={result.value} saved={result.saved} />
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

function ProbeTable({ probe, saved }: { probe: Probe; saved: boolean }) {
  return (
    <>
      <p className="text-lg font-semibold">
        Prices from {formatWeekdayDay(probe.signalDate)}
      </p>
      {saved && (
        <p className="text-warning">
          The newest data could not be loaded. This is the last saved copy.
        </p>
      )}
      <table className="w-full text-left tabular-nums">
        <caption className="sr-only">Prices</caption>
        <thead className="text-sm text-muted">
          <tr>
            <th scope="col" className="py-1 font-normal">
              Stock
            </th>
            <th scope="col" className="py-1 text-right font-normal">
              Yahoo
            </th>
            <th scope="col" className="py-1 text-right font-normal">
              NSE
            </th>
          </tr>
        </thead>
        <tbody>
          {probe.rows.map((row) => (
            <tr key={row.symbol} className="border-t border-border">
              <th scope="row" className="py-1 font-semibold">
                {row.symbol}
              </th>
              <td className="py-1 text-right">{formatPrice(row.close)}</td>
              <td className="py-1 text-right">
                {row.nseClose === null ? (
                  <span className="text-muted">not checked</span>
                ) : (
                  formatPrice(row.nseClose)
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3 id="sources-heading" className="text-sm text-muted">
        Sources
      </h3>
      <ul aria-labelledby="sources-heading" className="flex flex-col gap-1">
        {probe.sources.map((source) => (
          <li key={source.name} className="flex justify-between gap-2">
            <span>{SOURCE_NAMES[source.name] ?? source.name}</span>
            <span className={source.ok ? '' : 'text-muted'}>
              {source.ok
                ? 'answered'
                : source.status === 0
                  ? 'no answer'
                  : `no answer (${source.status})`}
              , {source.seconds.toFixed(1)} s
            </span>
          </li>
        ))}
      </ul>
    </>
  )
}
