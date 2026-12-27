import { expect, test } from 'vitest'
import cases from '../../fixtures/costs/cases.json'
import type { CostSettings } from './costs.ts'
import { positionSize } from './sizing.ts'

const costsOf = (name: string) =>
  cases.find((c) => c.name === name)!.costs as CostSettings
const resident = costsOf('resident')
const nri = costsOf('nri-non-pis')
const allZero = costsOf('all-zero')

const plan = {
  limit: 1012.5,
  stop: 950,
  target: 1075,
  atr: 25,
  hold: 20 as const,
}
const limits = {
  account: 500000,
  maxLossPct: 1,
  maxPositionPct: 25,
  maxOpenTrades: 5,
}

test('the three examples of the spec', () => {
  expect(positionSize(plan, allZero, limits, 500000, 8.832)).toMatchObject({
    shares: 80,
    amount: 81000,
    lossAtStop: 5000,
    limitedBy: 'loss',
  })
  const r = positionSize(plan, resident, limits, 500000, 8.832)
  expect(r).toMatchObject({
    shares: 77,
    chanceShares: 77,
    amount: 77962.5,
    limitedBy: 'loss',
  })
  expect(r.lossAtStop).toBeCloseTo(4996.238, 3)
  expect(positionSize(plan, nri, limits, 500000, 8.832)).toMatchObject({
    shares: 68,
    amount: 68850,
  })
})

test('free cash changes the shares, not the chance', () => {
  expect(positionSize(plan, resident, limits, 40000, 8.832)).toMatchObject({
    shares: 39,
    chanceShares: 77,
    limitedBy: 'cash',
  })
})

test('one share above a limit gives 0 shares, and the chance uses one', () => {
  const dear = {
    limit: 131300,
    stop: 124800,
    target: 137800,
    atr: 2600,
    hold: 20 as const,
  }
  expect(positionSize(dear, resident, limits, 500000, 8.832)).toMatchObject({
    shares: 0,
    chanceShares: 1,
    limitedBy: 'loss',
  })
  expect(
    positionSize({ ...dear, stop: 129000 }, resident, limits, 500000, 8.832),
  ).toMatchObject({ shares: 0, limitedBy: 'position' })
})
