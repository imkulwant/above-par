import { expect, test } from 'vitest'
import cases from '../../fixtures/costs/cases.json'
import latest from '../../fixtures/contract/latest.json'
import type { LatestRow, MarketInfo, Odds, OddsByHold } from './contract.ts'
import type { CostSettings } from './costs.ts'
import {
  averageNotice,
  changeText,
  parNotice,
  planView,
  pointsSinceLastList,
  rankPlans,
} from './planView.ts'

const timeQ = [
  -0.95, -0.62, -0.41, -0.22, -0.05, 0.1, 0.28, 0.47, 0.7, 0.98, 1.45,
]
const byHold = (odds: Odds): OddsByHold => ({
  '5': odds,
  '10': odds,
  '20': odds,
  '40': odds,
  '60': odds,
})
const par = {
  target: 0.33,
  stop: 0.42,
  time: 0.25,
  avgR: 0.086,
  se: 0.004,
  timeQ,
}
const market = { ...latest.markets.NSE, par: byHold(par) } as MarketInfo
const row = (symbol: string, odds: Odds): LatestRow => ({
  symbol,
  name: `${symbol} Industries`,
  kind: 'stock',
  exchange: 'NSE',
  currency: 'INR',
  industry: 'Capital Goods',
  close: 1000,
  atr: 25,
  tick: 0.1,
  limit: 1012.5,
  stop: 950,
  target: 1075,
  setups: ['breakout_20d'],
  odds: byHold(odds),
})
const alfa = row('ALFA', {
  target: 0.355,
  stop: 0.395,
  time: 0.25,
  avgR: 0.125,
  se: 0.006,
  timeQ,
})
const beta = row('BETA', {
  target: 0.34,
  stop: 0.41,
  time: 0.25,
  avgR: 0.1,
  se: 0.006,
  timeQ,
})
const inputs = {
  costs: cases[0]!.costs as CostSettings,
  limits: {
    account: 500000,
    maxLossPct: 1,
    maxPositionPct: 25,
    maxOpenTrades: 5,
  },
  hold: 20 as const,
  freeCash: 500000,
}

test('the complete plan of one stock', () => {
  const v = planView(alfa, market, inputs)
  expect(v.shares).toBe(77)
  expect(v.costR).toBeCloseTo(0.04902, 5)
  expect(v.chance.profit).toBeCloseTo(0.488497, 6)
  expect(v.chance.par).toBeCloseTo(0.463497, 6)
  expect(v.costs.total).toBeCloseTo(188.7286, 4)
  expect(v.breakEven).toBeCloseTo(1015, 6)
  expect(v.gainAtTarget).toBeCloseTo(4618.781, 3)
  // avgR after costs × shares × 2 × ATR
  expect(v.averageResult).toBeCloseTo(292.5214, 4)
  expect(v.lastExitDate).toBe(market.lastExitDate['20'])
  // What-if: the given number counts
  expect(planView(alfa, market, inputs, 24).costR).toBeCloseTo(0.05782, 5)
})

test('ranking and notices', () => {
  expect(
    rankPlans([beta, alfa], market, inputs).map((p) => p.row.symbol),
  ).toEqual(['ALFA', 'BETA'])
  expect(parNotice({ ...market, beatsPar: false })).toBe(
    'These chances are close to par. Treat the order as a rough ranking.',
  )
  expect(parNotice({ ...market, beatsPar: true })).toBeNull()
  expect(averageNotice(-0.0504)).toBe(
    'At your costs, trades like this lose 0.05R on average.',
  )
  expect(averageNotice(0)).toBeNull()
})

test('the change since the last list uses the costs of today for both days', () => {
  const prevOdds = byHold({ ...alfa.odds['20'], target: 0.335, stop: 0.415 })
  const v = planView({ ...alfa, prevOdds }, market, inputs)
  // 49% today, 47% with the last list's odds and today's costs.
  expect(pointsSinceLastList(v, market)).toBe(2)
  expect(pointsSinceLastList(planView(alfa, market, inputs), market)).toBeNull()
  expect(changeText(2)).toBe('+2 points since the last list')
  expect(changeText(-1)).toBe('\u22121 point since the last list')
  expect(changeText(0)).toBe('No change since the last list')
})
