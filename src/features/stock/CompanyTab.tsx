import { useEffect, useState } from 'react'
import { dataClient } from '../../data/dataFiles/client'
import { companyGroups } from '../../domain/companyView'
import type { CompanyRow } from '../../domain/contract'
import { formatDayWithYear } from '../../domain/format'
import { Loading } from '../../ui/Loading'
import { FigureTable } from './FigureTable'
import { GradeList } from './GradeList'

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
export function CompanyTab({ symbol }: { symbol: string }) {
  const [state, setState] = useState<State>({ status: 'loading' })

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

  if (state.status === 'loading') return <Loading />
  if (state.status === 'error')
    return (
      <p className="text-warning">
        The company facts could not be loaded. The plan does not depend on them.
      </p>
    )

  const row = state.bySymbol.get(symbol)
  if (!row)
    return <p className="text-muted">No company facts for this stock yet.</p>

  return (
    <div className="flex flex-col gap-4">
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
