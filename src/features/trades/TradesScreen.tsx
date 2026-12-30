import { useId } from 'react'
import { EmptyState } from '../../ui/EmptyState'
import { Loading } from '../../ui/Loading'
import { Screen } from '../../ui/Screen'
import { BoughtQuestion } from './BoughtQuestion'
import { useTrades, type TradeItem } from './useTrades'

function TradeCard({
  item: { trade, advice },
  perSek,
}: {
  item: TradeItem
  perSek: number
}) {
  const nameId = useId()
  // "Not bought" from the rule leaves the trade ordered, so it can still be corrected.
  const asks =
    advice.asks === 'bought' ||
    (advice.kind === 'not_filled' && trade.status === 'ordered')
  return (
    <article
      aria-labelledby={nameId}
      className="flex flex-col gap-3 rounded-card bg-surface p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id={nameId} className="text-lg font-semibold">
          {trade.name}
        </h2>
        <p className="text-sm text-muted">
          {trade.kind === 'paper' ? 'Paper' : 'Real money'} · {trade.shares}{' '}
          {trade.shares === 1 ? 'share' : 'shares'}
        </p>
      </div>
      <p className="text-lg">{advice.text}</p>
      {asks && <BoughtQuestion trade={trade} advice={advice} perSek={perSek} />}
    </article>
  )
}

/** Every trade with what to do today. */
export function TradesScreen() {
  const state = useTrades()
  return (
    <Screen title="Trades">
      {state.status === 'loading' && <Loading />}
      {state.status === 'error' && (
        <p role="alert" className="text-danger">
          {state.message}
        </p>
      )}
      {state.status === 'ready' &&
        (state.trades.length === 0 ? (
          <EmptyState
            title="No trades yet"
            description="Open a stock and choose “I bought this” to follow a trade here."
          />
        ) : (
          <ul className="flex flex-col gap-3">
            {state.trades.map((item) => (
              <li key={item.trade.id}>
                <TradeCard item={item} perSek={state.market.perSek} />
              </li>
            ))}
          </ul>
        ))}
    </Screen>
  )
}
