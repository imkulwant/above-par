import { useId } from 'react'
import backtest from '../../../engine/model/backtest.json'
import type { Hold } from '../../domain/contract'
import { formatNumber, formatPercent, formatR } from '../../domain/format'

/**
 * What the rule did on past prices, from engine/model/backtest.json as
 * `npm run research` wrote it. Kept apart from the track record and said to
 * be what it is.
 */
export function BacktestCard({ hold }: { hold: Hold }) {
  const id = useId()
  const row = backtest.rows.find((r) => r.hold === hold)
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-2 rounded-card border border-border p-4"
    >
      <h2 id={id} className="font-semibold">
        Backtest, not the track record
      </h2>
      <p>
        Calculated on past prices before the app existed. Real results are often
        worse.
      </p>
      {row ? (
        <p className="tabular-nums text-muted">
          {backtest.from} to {backtest.to}, {formatNumber(row.trades)} trades:
          predicted {formatPercent(row.predicted)}, par {formatPercent(row.par)}
          , made a profit {formatPercent(row.actual)}, average{' '}
          {formatR(row.averageR)} after {backtest.costPerSide}% cost per side.
        </p>
      ) : (
        <p className="text-muted">No backtest for this holding time.</p>
      )}
    </section>
  )
}
