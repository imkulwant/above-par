import type { MarketInfo } from '../../domain/contract'
import { formatMoney } from '../../domain/format'
import { plannedDay } from '../../domain/marketTime'
import type { PlanInputs, PlanView } from '../../domain/planView'
import { BoughtButton } from '../trades/BoughtSheet'
import { LIMIT_NAMES } from '../today/StockListRow'
import { usePrices } from '../today/usePrices'
import { ChanceCard } from './ChanceCard'
import { OddsBar } from './OddsBar'
import { PlanFigures } from './PlanFigures'
import { PriceChart } from './PriceChart'

const price = (value: number) => formatMoney(value, 'INR', 2)

/** The plan in words, as it is entered at the broker. */
export function planSentence(view: PlanView, market: MarketInfo): string {
  const { plan } = view
  const day = (date: string) => plannedDay(date, market.provisionalFrom)
  return (
    `Buy at ${price(plan.limit)} or less on ${day(market.entryDate)}. ` +
    `Sell at ${price(plan.stop)} if it falls, at ${price(plan.target)} if it rises, ` +
    `and otherwise on ${day(view.lastExitDate)}.`
  )
}

function Shares({ view }: { view: PlanView }) {
  const { size } = view
  return (
    <section aria-label="Shares" className="flex flex-col gap-1">
      <p className="flex flex-wrap items-baseline gap-x-3">
        <span className="text-2xl font-bold tabular-nums">
          {size.shares} {size.shares === 1 ? 'share' : 'shares'}
        </span>
        <span className="tabular-nums">
          {formatMoney(view.shares * view.plan.limit, 'INR')}
        </span>
      </p>
      {size.shares === 0 ? (
        <p className="text-warning">
          One share is above {LIMIT_NAMES[size.limitedBy]}. The chance and cost
          are for one share.
        </p>
      ) : (
        <p className="text-sm text-muted">
          Limited by {LIMIT_NAMES[size.limitedBy]}.
        </p>
      )}
      <p className="text-sm text-muted">
        A bad overnight gap can lose more than this.
      </p>
    </section>
  )
}

/** Everything about the plan: chance, chart, the plan in words, shares and costs. */
export function PlanTab({
  view,
  market,
  inputs,
  stale,
}: {
  view: PlanView
  market: MarketInfo
  inputs: PlanInputs
  /** A later session has closed since the list was made. */
  stale: boolean
}) {
  const prices = usePrices()
  const { row } = view
  return (
    <div className="flex flex-col gap-5">
      <ChanceCard view={view} />
      <OddsBar odds={row.odds[view.hold]} />
      <PriceChart
        name={row.name}
        symbol={row.symbol}
        prices={prices}
        plan={view.plan}
      />
      <p className="text-lg">{planSentence(view, market)}</p>
      <Shares view={view} />
      {/* Prices have moved since an old plan: nothing to record from it. */}
      {!stale && row.oldSignalDate === undefined && (
        <BoughtButton view={view} market={market} inputs={inputs} />
      )}
      <PlanFigures view={view} perSek={market.perSek} />
      <p className="text-sm text-muted">
        {row.bandPct === undefined
          ? 'No fixed daily price limit'
          : `Daily price limit ${row.bandPct}%`}
      </p>
    </div>
  )
}
