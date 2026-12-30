import { useLiveQuery } from 'dexie-react-hooks'
import {
  toggleWatched,
  watchedSymbols,
} from '../../data/repositories/watchlist'
import type { MarketInfo } from '../../domain/contract'
import {
  changeText,
  pointsSinceLastList,
  type PlanView,
} from '../../domain/planView'
import { Button } from '../../ui/Button'
import { Loading } from '../../ui/Loading'
import { StockList, type ListedPlan } from './StockList'

/** Kept with each stock opened from here, so the Watchlist stays beside it. */
export const FROM_WATCHLIST = { from: 'watchlist' } as const

/**
 * The starred stocks, best chance first, with the change since the last list.
 * A starred stock that is not in today's list keeps a row, so it can be removed.
 */
export function WatchlistTab({
  plans,
  market,
  selected,
}: {
  plans: readonly PlanView[]
  market: MarketInfo
  selected: string | null
}) {
  const symbols = useLiveQuery(watchedSymbols)
  if (symbols === undefined) return <Loading />
  if (symbols.length === 0)
    return <p className="text-muted">Star a stock to follow its chance here.</p>

  const watched = new Set(symbols)
  const listed: ListedPlan[] = []
  plans.forEach((view, i) => {
    if (!watched.has(view.row.symbol)) return
    const points = pointsSinceLastList(view, market)
    listed.push({
      view,
      rank: i + 1,
      change: points === null ? undefined : changeText(points),
    })
  })
  const listedSymbols = new Set(listed.map((item) => item.view.row.symbol))
  const missing = symbols.filter((symbol) => !listedSymbols.has(symbol))

  return (
    <div className="flex flex-col gap-3">
      {listed.length > 0 && (
        <StockList
          items={listed}
          selected={selected}
          label="Watchlist"
          linkState={FROM_WATCHLIST}
        />
      )}
      {missing.length > 0 && (
        <ul aria-label="Not in today's list" className="flex flex-col gap-1">
          {missing.map((symbol) => (
            <li
              key={symbol}
              className="flex items-center justify-between gap-3 px-3"
            >
              <span className="flex flex-col">
                <span className="font-semibold">{symbol}</span>
                <span className="text-sm text-muted">Not in today's list</span>
              </span>
              <Button
                variant="ghost"
                aria-label={`Remove ${symbol} from the watchlist`}
                onClick={() => void toggleWatched(symbol)}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
