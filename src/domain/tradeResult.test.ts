import { expect, test } from 'vitest'
import { exampleTrade as alfa } from '../test/exampleTrade.ts'
import { tradeResult } from './tradeResult.ts'

test('the result of the example trade sold at the target', () => {
  const x = tradeResult(alfa, 1075, 0.114)
  expect(x.costs).toBeCloseTo(193.4907, 4)
  expect(x.profit).toBeCloseTo(4811.5093, 4)
  expect(x.r).toBeCloseTo(1.249743, 6)
  expect(x.profitSek).toBeCloseTo(610.7281, 4)
  // 77 × 1010 × (0.114 − 0.1132)
  expect(x.fromRate).toBeCloseTo(62.216, 4)
  expect(
    tradeResult({ ...alfa, realCosts: 210 }, 1075, 0.114).profit,
  ).toBeCloseTo(4795, 6)
})
