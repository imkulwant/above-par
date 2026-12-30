import { useId, useState } from 'react'
import { Link } from 'react-router'
import { compareTrades } from '../../domain/advice'
import type { MarketInfo } from '../../domain/contract'
import {
  formatDay,
  formatMoney,
  formatR,
  formatSignedMoney,
} from '../../domain/format'
import type { Trade } from '../../domain/types'
import { Button } from '../../ui/Button'
import { EmptyState } from '../../ui/EmptyState'
import { Loading } from '../../ui/Loading'
import { Screen } from '../../ui/Screen'
import { AdviceCard } from './AdviceCard'
import {
  closedResult,
  KIND_NAMES,
  lastPrice,
  openResult,
  REASON_NAMES,
} from './figures'
import { presetFromAdvice, SoldSheet, type SalePreset } from './SoldSheet'
import { UpdatedChance } from './UpdatedChance'
import { useTrades, type TradeItem } from './useTrades'

const active = (t: Trade) => t.status === 'ordered' || t.status === 'open'

/** The result so far, how old its price is, and the updated chance. */
export function OpenFigures({
  item: { trade, prices },
  market,
}: {
  item: TradeItem
  market: MarketInfo
}) {
  const result = openResult(trade, prices, market)
  const last = lastPrice(prices, market.signalDate)
  if (!result || !last || !prices) return null
  return (
    <div className="flex flex-col gap-1">
      <p className="tabular-nums">
        Result so far {formatSignedMoney(result.profit)}, {formatR(result.r)}
      </p>
      {last.date < market.signalDate && (
        <p className="text-sm text-warning">
          Last price from {formatDay(last.date)}
        </p>
      )}
      <UpdatedChance trade={trade} market={market} prices={prices} />
    </div>
  )
}

function ClosedFigures({
  trade,
  market,
}: {
  trade: Trade
  market: MarketInfo
}) {
  const result = closedResult(trade, market)
  if (!result || trade.exit === null || !trade.exitDate) return null
  const reason = trade.exitReason && REASON_NAMES[trade.exitReason]
  return (
    <div className="flex flex-col gap-1">
      <p>
        Sold at {formatMoney(trade.exit, 'INR', 2)} on{' '}
        {formatDay(trade.exitDate)}
        {reason && `, ${reason.toLowerCase()}`}.
      </p>
      <p className="text-lg font-semibold tabular-nums">
        <span>{formatSignedMoney(result.profit)}</span>,{' '}
        <span>{formatR(result.r)}</span>
      </p>
    </div>
  )
}

function TradeCard({
  item,
  market,
  level,
}: {
  item: TradeItem
  market: MarketInfo
  level: 3 | 4
}) {
  const { trade, advice } = item
  const nameId = useId()
  const [selling, setSelling] = useState<SalePreset | null>(null)
  const Heading = level === 3 ? 'h3' : 'h4'
  return (
    <article
      aria-labelledby={nameId}
      className="flex flex-col gap-3 rounded-card bg-surface p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <Heading id={nameId} className="text-lg font-semibold">
          <Link
            to={`/trades/${trade.id}`}
            className="tap-target inline-flex items-center text-accent-fg"
          >
            {trade.name}
          </Link>
        </Heading>
        <p className="text-sm text-muted">
          {trade.shares} {trade.shares === 1 ? 'share' : 'shares'}
        </p>
      </div>
      {trade.status === 'closed' ? (
        <ClosedFigures trade={trade} market={market} />
      ) : (
        <AdviceCard
          trade={trade}
          advice={advice}
          perSek={market.perSek}
          onSold={() => setSelling(presetFromAdvice(advice))}
        />
      )}
      {trade.status === 'open' && (
        <>
          <OpenFigures item={item} market={market} />
          <Button
            variant="secondary"
            onClick={() =>
              setSelling({ price: null, date: null, reason: 'other' })
            }
            className="self-start"
          >
            I sold this
          </Button>
        </>
      )}
      {trade.status === 'open' && (
        <SoldSheet
          open={selling !== null}
          onClose={() => setSelling(null)}
          trade={trade}
          market={market}
          preset={selling ?? { price: null, date: null, reason: 'other' }}
        />
      )}
    </article>
  )
}

/** The results of one kind: closed trades, and open ones so far. */
function Totals({ items, market }: { items: TradeItem[]; market: MarketInfo }) {
  const sum = (results: ({ profit: number } | null)[]) =>
    results.reduce((total, r) => total + (r?.profit ?? 0), 0)
  const closed = items.filter((i) => i.trade.status === 'closed')
  const open = items.filter((i) => i.trade.status === 'open')
  if (closed.length === 0 && open.length === 0) return null
  return (
    <div className="flex flex-col tabular-nums">
      {closed.length > 0 && (
        <p>
          Closed trades{' '}
          {formatSignedMoney(
            sum(closed.map((i) => closedResult(i.trade, market))),
          )}
        </p>
      )}
      {open.length > 0 && (
        <p>
          Open trades so far{' '}
          {formatSignedMoney(
            sum(open.map((i) => openResult(i.trade, i.prices, market))),
          )}
        </p>
      )}
    </div>
  )
}

function KindSection({
  kind,
  items,
  market,
}: {
  kind: Trade['kind']
  items: TradeItem[]
  market: MarketInfo
}) {
  const titleId = useId()
  const closedId = useId()
  const current = items.filter((i) => active(i.trade)).sort(compareTrades)
  // Sold, or not bought: the newest first.
  const done = items
    .filter((i) => !active(i.trade))
    .sort((a, b) =>
      (b.trade.exitDate ?? b.trade.plan.entryDate).localeCompare(
        a.trade.exitDate ?? a.trade.plan.entryDate,
      ),
    )
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <h2 id={titleId} className="text-xl font-bold">
        {KIND_NAMES[kind]}
      </h2>
      <Totals items={items} market={market} />
      {current.length > 0 && (
        <ul className="flex flex-col gap-3">
          {current.map((item) => (
            <li key={item.trade.id}>
              <TradeCard item={item} market={market} level={3} />
            </li>
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <section aria-labelledby={closedId} className="flex flex-col gap-3">
          <h3 id={closedId} className="text-lg font-semibold">
            Closed
          </h3>
          <ul className="flex flex-col gap-3">
            {done.map((item) => (
              <li key={item.trade.id}>
                <TradeCard item={item} market={market} level={4} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  )
}

/** Every trade with what to do today: real money first, then paper. */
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
          (['real', 'paper'] as const).map((kind) => {
            const items = state.trades.filter((i) => i.trade.kind === kind)
            return (
              items.length > 0 && (
                <KindSection
                  key={kind}
                  kind={kind}
                  items={items}
                  market={state.market}
                />
              )
            )
          })
        ))}
    </Screen>
  )
}
