import type { MarketInfo } from '../../domain/contract'
import { formatMoney, formatNumber, formatPercent } from '../../domain/format'

/** The Nifty 50, how many stocks are in a rising trend, and the krona. */
export function MarketLine({ market }: { market: MarketInfo }) {
  return (
    <section
      aria-label="Market"
      className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted"
    >
      <p>
        Nifty 50{' '}
        <span className="font-semibold text-text tabular-nums">
          {formatNumber(market.indexClose, 2)}
        </span>
        , {market.indexAbove200d ? 'above' : 'below'} its 200-day average
      </p>
      <p>
        {formatPercent(market.shareAbove200d)} of stocks above their 200-day
        average
      </p>
      <p>1 kr = {formatMoney(market.perSek, 'INR', 2)}</p>
    </section>
  )
}
