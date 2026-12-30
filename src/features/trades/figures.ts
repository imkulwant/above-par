import type { MarketInfo, PriceRow } from '../../domain/contract'
import { tradeResult, type TradeResult } from '../../domain/tradeResult'
import type { Trade } from '../../domain/types'

export const KIND_NAMES: Record<Trade['kind'], string> = {
  paper: 'Paper',
  real: 'Real money',
}

export const REASON_NAMES: Record<NonNullable<Trade['exitReason']>, string> = {
  target: 'Target',
  stop: 'Stop',
  time: 'Last day',
  other: 'Other',
}

/** The newest close of the stock up to the list, and its day. */
export function lastPrice(
  prices: PriceRow | undefined,
  signalDate: string,
): { price: number; date: string } | null {
  if (!prices) return null
  for (let i = prices.sessions.length - 1; i >= 0; i--) {
    const date = prices.sessions[i]!
    const bar = prices.bars[i]
    if (date <= signalDate && bar && bar[3] > 0) return { price: bar[3], date }
  }
  return null
}

/** The result of a sold trade, at the rate of the day it was sold. */
export function closedResult(t: Trade, market: MarketInfo): TradeResult | null {
  if (t.status !== 'closed' || t.exit === null) return null
  return tradeResult(t, t.exit, t.fxAtSell ?? 1 / market.perSek)
}

/** The result of a bought trade at the newest close, at today's rate. */
export function openResult(
  t: Trade,
  prices: PriceRow | undefined,
  market: MarketInfo,
): TradeResult | null {
  const last = lastPrice(prices, market.signalDate)
  if (t.status !== 'open' || t.fill === null || !last) return null
  return tradeResult(t, last.price, 1 / market.perSek)
}
