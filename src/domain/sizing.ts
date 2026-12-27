// How many shares: the largest whole number within the loss, the position and
// the free cash, as in the spec's "Position size and what-if".
import { tradeCosts, type CostSettings } from './costs.ts'
import type { RulePlan } from './rule.ts'

export interface SizeLimits {
  account: number
  maxLossPct: number
  maxPositionPct: number
  maxOpenTrades: number
}

type Limit = 'loss' | 'position' | 'cash'

/** The largest n from 0 to high for which fits(n) holds; fits must hold for every smaller n. */
function largest(fits: (n: number) => boolean, high: number): number {
  let low = 0
  let top = Math.max(0, Math.floor(high))
  while (low < top) {
    const middle = Math.ceil((low + top) / 2)
    if (fits(middle)) low = middle
    else top = middle - 1
  }
  return low
}

export function positionSize(
  plan: RulePlan,
  c: CostSettings,
  l: SizeLimits,
  freeCash: number,
  perSek: number,
): {
  shares: number
  chanceShares: number
  amount: number
  lossAtStop: number
  limitedBy: Limit
} {
  const trade = (shares: number, sellPrice: number) =>
    tradeCosts(c, {
      shares,
      buyPrice: plan.limit,
      sellPrice,
      hold: plan.hold,
      perSek,
    })
  // Assumes the highest price was paid, and counts every cost.
  const loss = (n: number) =>
    n * (plan.limit - plan.stop) + trade(n, plan.stop).total
  const maxLoss = (l.account * l.maxLossPct) / 100
  const maxPosition = (l.account * l.maxPositionPct) / 100
  const rules: [Limit, (n: number) => boolean][] = [
    ['loss', (n) => loss(n) <= maxLoss],
    ['position', (n) => n * plan.limit <= maxPosition],
    ['cash', (n) => n * plan.limit + trade(n, plan.limit).buy <= freeCash],
  ]
  const high = Math.min(
    maxPosition / plan.limit,
    plan.limit > plan.stop ? maxLoss / (plan.limit - plan.stop) : Infinity,
  )
  const keeps = (count: number) => (n: number) =>
    rules.slice(0, count).every(([, fits]) => fits(n))
  // The chance ignores free cash, or a fully invested account would make every chance look worse.
  const allowed = largest(keeps(2), high)
  const shares = largest(keeps(3), high)
  const limitedBy = rules.find(([, fits]) => !fits(shares + 1))?.[0] ?? 'loss'
  return {
    shares,
    chanceShares: Math.max(1, allowed),
    amount: shares * plan.limit,
    lossAtStop: shares > 0 ? loss(shares) : 0,
    limitedBy,
  }
}
