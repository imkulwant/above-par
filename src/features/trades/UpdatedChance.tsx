import { useEffect, useMemo, useState } from 'react'
import type { MarketInfo, Odds, PriceRow } from '../../domain/contract'
import { costR } from '../../domain/costs'
import { formatPercent } from '../../domain/format'
import { chanceOf } from '../../domain/odds'
import { replay, replayInputFor } from '../../domain/replay'
import type { Trade } from '../../domain/types'

/** One replay per trade and list: it takes a moment, and its answer is fixed. */
const replayed = new Map<string, Odds>()

/** The chance of a profit from here, replayed after the first paint. */
export function UpdatedChance({
  trade,
  market,
  prices,
}: {
  trade: Trade
  market: MarketInfo
  prices: PriceRow
}) {
  const input = useMemo(
    () => replayInputFor(trade, market, prices),
    [trade, market, prices],
  )
  // The paper and the real copy of a plan share a seed, not a price paid.
  const key = input && `${trade.id}|${input.key}|${trade.fill}`
  const [done, setDone] = useState<{ key: string; odds: Odds } | null>(null)

  useEffect(() => {
    if (!input || !key || replayed.has(key)) return
    const id = window.setTimeout(() => {
      const odds = replay(input)
      replayed.set(key, odds)
      setDone({ key, odds })
    }, 0)
    return () => window.clearTimeout(id)
  }, [input, key])

  const odds = key
    ? (replayed.get(key) ?? (done?.key === key ? done.odds : null))
    : null
  if (!odds || trade.fill === null) return null
  const { plan } = trade
  const r = costR(trade.costs, {
    shares: trade.shares,
    buyPrice: trade.fill,
    atr: plan.atr,
    hold: plan.hold,
    perSek: trade.fxAtBuy ? 1 / trade.fxAtBuy : market.perSek,
  })
  const chance = chanceOf(odds, market.par[plan.hold], r)
  return (
    <div className="flex flex-col gap-1">
      <p>
        Chance of a profit now{' '}
        <strong className="tabular-nums">{formatPercent(chance.profit)}</strong>
        , par for a new trade is {formatPercent(chance.par)}.
      </p>
      <p className="text-sm text-muted">
        In the test, chances worked out this way were a few points too low.
      </p>
    </div>
  )
}
