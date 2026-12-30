// Everything a screen shows about one stock at one holding time.
import type { Hold, LatestRow, MarketInfo } from './contract.ts'
import { breakEven, costR, tradeCosts, type CostSettings } from './costs.ts'
import { formatR } from './format.ts'
import { chanceOf, compareChances, type Chance } from './odds.ts'
import type { RulePlan } from './rule.ts'
import { positionSize, type SizeLimits } from './sizing.ts'

export interface PlanInputs {
  costs: CostSettings
  limits: SizeLimits
  hold: Hold
  freeCash: number
}

export interface PlanView {
  row: LatestRow
  hold: Hold
  plan: RulePlan
  chance: Chance
  size: ReturnType<typeof positionSize>
  costs: { buy: number; sell: number; custody: number; total: number }
  costR: number
  breakEven: number
  gainAtTarget: number
  lossAtStop: number
  averageResult: number
  lastExitDate: string
  shares: number
}

/** With `shares` (What-if) that number counts for everything. Without it, the
 * chance uses the shares the loss and position allow, and the amounts use the
 * shares the free cash allows too, or one share when that is 0. */
export function planView(
  row: LatestRow,
  market: MarketInfo,
  inputs: PlanInputs,
  shares?: number,
): PlanView {
  const { hold } = inputs
  const plan: RulePlan = {
    limit: row.limit,
    stop: row.stop,
    target: row.target,
    atr: row.atr,
    hold,
  }
  const perSek = market.perSek
  const size = positionSize(
    plan,
    inputs.costs,
    inputs.limits,
    inputs.freeCash,
    perSek,
  )
  const chanceShares = shares ?? size.chanceShares
  const shown = shares ?? (size.shares || size.chanceShares)
  const base = { buyPrice: plan.limit, hold, perSek }
  const r = costR(inputs.costs, {
    ...base,
    shares: chanceShares,
    atr: plan.atr,
  })
  const chance = chanceOf(row.odds[hold], market.par[hold], r)
  const at = (sellPrice: number) =>
    tradeCosts(inputs.costs, { ...base, shares: shown, sellPrice })
  return {
    row,
    hold,
    plan,
    chance,
    size,
    costs: at(plan.limit),
    costR: r,
    breakEven: breakEven(inputs.costs, {
      ...base,
      shares: shown,
      tick: row.tick,
    }),
    gainAtTarget: shown * (plan.target - plan.limit) - at(plan.target).total,
    lossAtStop: shown * (plan.limit - plan.stop) + at(plan.stop).total,
    averageResult: chance.avgR * shown * 2 * plan.atr,
    lastExitDate: market.lastExitDate[hold],
    shares: shown,
  }
}

/** Best chance first. */
export function rankPlans(
  rows: LatestRow[],
  market: MarketInfo,
  inputs: PlanInputs,
): PlanView[] {
  return rows
    .map((row) => planView(row, market, inputs))
    .sort((a, b) => compareChances(a.chance, b.chance))
}

/** null when the method beat par. */
export function parNotice(market: MarketInfo): string | null {
  return market.beatsPar
    ? null
    : 'These chances are close to par. Treat the order as a rough ranking.'
}

/** null from 0 upwards. */
export function averageNotice(avgR: number): string | null {
  if (avgR >= 0) return null
  const loss = formatR(-avgR).replace('+', '')
  return loss === '0.00R'
    ? null
    : `At your costs, trades like this lose ${loss} on average.`
}

/**
 * Whole percentage points the chance moved since the last list, both worked
 * out with today's costs. null when the row has no odds of the last list.
 */
export function pointsSinceLastList(
  view: PlanView,
  market: MarketInfo,
): number | null {
  const before = view.row.prevOdds?.[view.hold]
  if (!before) return null
  const then = chanceOf(before, market.par[view.hold], view.costR).profit
  return Math.round(view.chance.profit * 100) - Math.round(then * 100)
}

/** '+2 points since the last list', '−1 point since the last list'. */
export function changeText(points: number): string {
  if (points === 0) return 'No change since the last list'
  const size = Math.abs(points)
  const sign = points > 0 ? '+' : '\u2212'
  return `${sign}${size} ${size === 1 ? 'point' : 'points'} since the last list`
}
