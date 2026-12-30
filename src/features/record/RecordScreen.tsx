import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useId, useMemo, useState } from 'react'
import { dataClient } from '../../data/dataFiles/client'
import { getSetting, setSetting } from '../../data/repositories/settings'
import type { Hold, RecordMonth } from '../../domain/contract'
import { formatPercent, formatR } from '../../domain/format'
import { trackRecord, type RecordView } from '../../domain/trackRecord'
import { Loading } from '../../ui/Loading'
import { Screen } from '../../ui/Screen'
import { HoldSwitch } from '../today/HoldSwitch'
import { BacktestCard } from './BacktestCard'
import { COST_TEXT, RecordTable } from './RecordTable'

type Loaded =
  | { status: 'loading' }
  | { status: 'ready'; files: RecordMonth[]; failed: number; months: number }

/** Every month of the record, once, when this screen opens. */
async function loadRecord(): Promise<Loaded> {
  const months = await dataClient.recordMonths()
  const results = await Promise.all(
    months.map((month) => dataClient.record(month).catch(() => null)),
  )
  const files = results.flatMap((r) => (r?.status === 'ready' ? [r.value] : []))
  return {
    status: 'ready',
    files,
    failed: months.length - files.length,
    months: months.length,
  }
}

/**
 * Whether the published chances came true: the plans of the nightly run,
 * followed with the rule's own prices, beside the top 10 against all stocks
 * and, apart from both, the backtest. Only this screen loads the record.
 */
export function RecordScreen() {
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' })
  const savedHold = useLiveQuery(() => getSetting('hold'))
  const [chosenHold, setChosenHold] = useState<Hold | null>(null)
  const hold = chosenHold ?? savedHold

  useEffect(() => {
    let cancelled = false
    loadRecord().then(
      (result) => !cancelled && setLoaded(result),
      () =>
        !cancelled &&
        setLoaded({ status: 'ready', files: [], failed: 1, months: 1 }),
    )
    return () => {
      cancelled = true
    }
  }, [])

  const view = useMemo(
    () =>
      loaded.status === 'ready' && hold !== undefined
        ? trackRecord(loaded.files, hold)
        : null,
    [loaded, hold],
  )

  return (
    <Screen title="Track record">
      <div className="flex flex-col gap-1">
        <p>This follows the rule's own prices, not your trades.</p>
        <p className="text-muted">
          Trades overlap in time, so 30 trades prove less than they seem to.
        </p>
      </div>
      {hold === undefined || loaded.status === 'loading' ? (
        <Loading />
      ) : (
        <>
          <HoldSwitch
            value={hold}
            onChange={(next) => {
              setChosenHold(next)
              void setSetting('hold', next)
            }}
          />
          <LoadNotice loaded={loaded} />
          {view && loaded.files.length > 0 && (
            // grid-cols-1 caps the column at the screen's width, so the
            // table by month scrolls on its own with large text.
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
              <RecordTable view={view} />
              <AgainstCard view={view} />
            </div>
          )}
          <BacktestCard hold={hold} />
        </>
      )}
    </Screen>
  )
}

function LoadNotice({
  loaded,
}: {
  loaded: Extract<Loaded, { status: 'ready' }>
}) {
  if (loaded.months === 0)
    return (
      <p className="text-muted">
        Nothing recorded yet. Each evening's top 10 is recorded, and a trade
        counts here once it has closed.
      </p>
    )
  if (loaded.files.length === 0)
    return <p className="text-warning">The track record could not be loaded.</p>
  if (loaded.failed === 0) return null
  return (
    <p className="text-warning">
      {loaded.failed === 1
        ? 'One month could not be loaded.'
        : `${loaded.failed} months could not be loaded.`}
    </p>
  )
}

/** The top 10 and every stock of the list, over the same signal days. */
function AgainstCard({ view }: { view: RecordView }) {
  const id = useId()
  const { against, total } = view
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-2 rounded-card bg-surface p-4"
    >
      <h2 id={id} className="font-semibold">
        Top 10 against all stocks
      </h2>
      {against === null ? (
        <p className="text-muted">
          No signal day has a result for all stocks yet.
        </p>
      ) : !total.enough ? (
        <p className="text-muted">Too early to compare.</p>
      ) : (
        <>
          <p>
            Over the same {against.days} signal days, after {COST_TEXT}:
          </p>
          <ul className="flex flex-col gap-1 tabular-nums">
            <li className="font-semibold">
              Top 10: average {formatR(against.topAverageR)}, a profit in{' '}
              {formatPercent(against.topProfitRate)}
            </li>
            <li>
              All stocks: average {formatR(against.allAverageR)}, a profit in{' '}
              {formatPercent(against.allProfitRate)}
            </li>
          </ul>
          <p className="text-sm text-muted">
            All stocks follow the same rule from every stock of the list.
          </p>
        </>
      )}
    </section>
  )
}
