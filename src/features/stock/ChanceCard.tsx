import { formatPercent } from '../../domain/format'
import { averageNotice, type PlanView } from '../../domain/planView'

/** The chance of a profit after costs, with par, its range and the average. */
export function ChanceCard({ view }: { view: PlanView }) {
  const { chance } = view
  const notice = averageNotice(chance.avgR)
  return (
    <section
      aria-label="Chance of a profit"
      className="flex flex-col gap-1 rounded-card bg-surface p-4"
    >
      <p className="text-sm text-muted">Chance of a profit after your costs</p>
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-4xl font-bold tabular-nums">
          {formatPercent(chance.profit)}
        </span>
        <span className="text-muted tabular-nums">
          par is {formatPercent(chance.par)}
        </span>
        {chance.abovePar && (
          <span className="rounded-full border border-accent-fg px-2 text-sm font-medium text-accent-fg">
            Above par
          </span>
        )}
      </p>
      <p className="text-sm text-muted tabular-nums">
        between {formatPercent(chance.low)} and {formatPercent(chance.high)}
      </p>
      {notice && <p className="font-semibold text-warning">{notice}</p>}
    </section>
  )
}
