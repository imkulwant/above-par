// The result of one trade at a price: after costs, in R and in kronor. The
// sums are those of "The exact sums" in Task 6.7, so a trade adds up the same
// on Trades and in the portfolio.
import { tradeCosts } from './costs.ts'
import type { Trade } from './types.ts'

export interface TradeResult {
  /** All costs in rupees: the ones Kul entered, or else the calculated ones. */
  costs: number
  /** Rupees, after costs. */
  profit: number
  /** After costs: profit ÷ (shares × 2 × ATR). */
  r: number
  /** Kronor, after costs, with the change of the rupee included. */
  profitSek: number
  /** Kronor won or lost by the change of the rupee alone. */
  fromRate: number
}

/**
 * The result at `price`, with `fxNow` kronor for one rupee. For a closed
 * trade pass its exit and `fxAtSell`. A trade without a price paid uses the limit.
 */
export function tradeResult(
  t: Trade,
  price: number,
  fxNow: number,
): TradeResult {
  const paid = t.fill ?? t.plan.limit
  const f0 = t.fxAtBuy ?? fxNow
  const costs =
    t.realCosts ??
    tradeCosts(t.costs, {
      shares: t.shares,
      buyPrice: paid,
      sellPrice: price,
      hold: t.plan.hold,
      perSek: 1 / f0,
    }).total
  const profit = t.shares * (price - paid) - costs
  return {
    costs,
    profit,
    r: profit / (t.shares * 2 * t.plan.atr),
    profitSek: t.shares * price * fxNow - t.shares * paid * f0 - costs * fxNow,
    fromRate: t.shares * paid * (fxNow - f0),
  }
}
