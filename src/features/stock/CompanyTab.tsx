import { useEffect, useState } from 'react'
import { dataClient } from '../../data/dataFiles/client'
import { companyGroups, resultsLine } from '../../domain/companyView'
import type { CompanyRow } from '../../domain/contract'
import { toLocalDate } from '../../domain/dates'
import { formatDayWithYear } from '../../domain/format'
import { Loading } from '../../ui/Loading'
import { useNow } from '../../ui/useNow'
import { FigureTable } from './FigureTable'
import { GradeList } from './GradeList'

/** One minute is close enough to notice that the day changed. */
const TODAY_CHECK_MS = 60_000

type State =
  | { status: 'loading' }
  | {
      status: 'ready'
      asOf: string
      saved: boolean
      bySymbol: ReadonlyMap<string, CompanyRow>
    }
  | { status: 'error' }

/**
 * What the company earns, owes and is worth, with its grades. The weekly file
 * loads only when this tab opens, and a failure here leaves the plan alone.
 */
export function CompanyTab({
  symbol,
  resultsOn,
  resultsChecked,
}: {
  symbol: string
  resultsOn: string | undefined
  resultsChecked: boolean
}) {
  const [state, setState] = useState<State>({ status: 'loading' })
  const today = toLocalDate(useNow(TODAY_CHECK_MS))

  useEffect(() => {
    let cancelled = false
    dataClient.companies().then(
      (result) => {
        if (cancelled) return
        setState(
          result.status === 'ready'
            ? {
                status: 'ready',
                asOf: result.value.asOf,
                saved: result.saved,
                bySymbol: new Map(
                  result.value.rows.map((row) => [row.symbol, row]),
                ),
              }
            : { status: 'error' },
        )
      },
      () => !cancelled && setState({ status: 'error' }),
    )
    return () => {
      cancelled = true
    }
  }, [])

  const results = (
    <p className="font-semibold">
      {resultsLine(resultsOn, resultsChecked, today)}
    </p>
  )
  if (state.status === 'loading')
    return (
      <div className="flex flex-col gap-4">
        {results}
        <Loading />
      </div>
    )
  if (state.status === 'error')
    return (
      <div className="flex flex-col gap-4">
        {results}
        <p className="text-warning">
          The company facts could not be loaded. The plan does not depend on
          them.
        </p>
      </div>
    )

  const row = state.bySymbol.get(symbol)
  if (!row)
    return (
      <div className="flex flex-col gap-4">
        {results}
        <p className="text-muted">No company facts for this stock yet.</p>
      </div>
    )

  return (
    <div className="flex flex-col gap-4">
      {results}
      <GradeList grades={row.grades} group={row.group} />
      {row.reportedIn === 'USD' && (
        <p className="text-muted">
          Reported in US dollars and converted to rupees.
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        {companyGroups(row).map((group) => (
          <FigureTable key={group.title} group={group} />
        ))}
      </div>
      <p className="text-sm text-muted">
        Figures from {formatDayWithYear(state.asOf)}, from Yahoo. Amounts are in
        crore rupees: 1 crore is 10 million.
        {state.saved &&
          ' The newest file could not be loaded, so these are the last saved.'}
      </p>
    </div>
  )
}
