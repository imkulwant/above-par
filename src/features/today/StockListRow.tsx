import { Link } from 'react-router'
import { formatDay, formatPercent } from '../../domain/format'
import type { PlanView } from '../../domain/planView'

/** The limit that stops even one share, as a sentence names it. */
export const LIMIT_NAMES: Record<PlanView['size']['limitedBy'], string> = {
  loss: 'your largest loss per trade',
  position: 'your largest position',
  cash: 'your free cash',
}

const inWords = (chance: number) => `${Math.round(chance * 100)} percent`

export interface StockListRowProps {
  view: PlanView
  /** The place in the whole ranking, also when the list is filtered. */
  rank: number
  /** The stock open beside the list. */
  selected: boolean
  /** The change since the last list, on the Watchlist. */
  change?: string
  /** Kept in the history entry of the stock, such as the list it came from. */
  linkState?: unknown
}

/** One stock: its chance with par beside it, and the marks that matter. */
export function StockListRow({
  view,
  rank,
  selected,
  change,
  linkState,
}: StockListRowProps) {
  const { row, chance, size } = view
  const older = row.oldSignalDate && `From ${formatDay(row.oldSignalDate)}`
  const noShares =
    size.shares === 0 &&
    `0 shares: one share is above ${LIMIT_NAMES[size.limitedBy]}`
  // The name a screen reader gives the link, with every mark it shows.
  const label = [
    row.name,
    inWords(chance.profit),
    `par is ${inWords(chance.par)}`,
    chance.abovePar && 'above par',
    change,
    older,
    noShares,
  ]
    .filter(Boolean)
    .join(', ')

  return (
    <li>
      <Link
        to={`/stock/${encodeURIComponent(row.symbol)}`}
        state={linkState}
        aria-label={label}
        aria-current={selected ? 'page' : undefined}
        data-stock-row=""
        className={`tap-target flex items-center gap-3 rounded-control px-3 py-2 ${
          selected ? 'bg-surface-2' : 'active:bg-surface-2'
        }`}
      >
        <span className="w-6 shrink-0 text-right text-sm text-muted tabular-nums">
          {rank}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-semibold">{row.name}</span>
          <span className="truncate text-sm text-muted">
            {row.symbol} · {row.industry}
          </span>
          {change && (
            <span className="text-sm text-muted tabular-nums">{change}</span>
          )}
          {(chance.abovePar || older || noShares) && (
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-sm">
              {chance.abovePar && (
                <span className="rounded-full border border-accent-fg px-2 font-medium text-accent-fg">
                  Above par
                </span>
              )}
              {older && <span className="text-warning">{older}</span>}
              {noShares && <span className="text-muted">{noShares}</span>}
            </span>
          )}
        </span>
        <span className="flex shrink-0 flex-col items-end">
          <span className="text-xl font-bold tabular-nums">
            {formatPercent(chance.profit)}
          </span>
          <span className="text-sm text-muted tabular-nums">
            par is {formatPercent(chance.par)}
          </span>
        </span>
      </Link>
    </li>
  )
}
