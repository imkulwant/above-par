import { expect, test } from 'vitest'
import cases from '../../fixtures/costs/cases.json'
import {
  breakEven,
  costR,
  readCostDraft,
  tradeCosts,
  type CostDraft,
  type CostSettings,
} from './costs.ts'

test.each(
  cases as {
    name: string
    costs: CostSettings
    expected: Record<string, number>
  }[],
)('$name', ({ costs, expected }) => {
  const t = { shares: 50, buyPrice: 1012.5, hold: 20 as const, perSek: 8.832 }
  const flat = tradeCosts(costs, { ...t, sellPrice: 1012.5 })
  for (const k of ['buy', 'sell', 'custody', 'total'] as const)
    expect(flat[k]).toBeCloseTo(expected[k]!, 4)
  expect(costR(costs, { ...t, atr: 25 })).toBeCloseTo(expected.costR!, 6)
  expect(breakEven(costs, { ...t, tick: 0.1 })).toBeCloseTo(
    expected.breakEven!,
    6,
  )
  expect(
    50 * 62.5 - tradeCosts(costs, { ...t, sellPrice: 1075 }).total,
  ).toBeCloseTo(expected.gainAtTarget!, 3)
  expect(
    50 * 62.5 + tradeCosts(costs, { ...t, sellPrice: 950 }).total,
  ).toBeCloseTo(expected.lossAtStop!, 3)
})

const zero: CostDraft = {
  feePct: '0',
  feeFixed: '0',
  feePerShare: '0',
  feeMin: '0',
  feeMax: '0',
  feeTaxPct: '0',
  buyPct: '0',
  sellPct: '0',
  sellFixed: '0',
  fxPct: '0',
  spreadPct: '0',
  holdPct: '0',
  feeCurrency: 'trade',
}

test('0 is accepted, an empty field is not', () => {
  expect(readCostDraft(zero).ok).toBe(true)
  expect(readCostDraft({ ...zero, fxPct: '' })).toEqual({
    ok: false,
    errors: {
      fxPct: 'Enter a number. Use 0 if your broker does not charge this.',
    },
  })
})

test('limits', () => {
  expect(readCostDraft({ ...zero, feePct: '10,1' })).toMatchObject({
    errors: { feePct: 'Enter at most 10.' },
  })
  expect(readCostDraft({ ...zero, feeTaxPct: '18' }).ok).toBe(true)
  expect(readCostDraft({ ...zero, feeMin: '100', feeMax: '50' })).toMatchObject(
    {
      errors: { feeMax: 'The highest commission cannot be below the lowest.' },
    },
  )
  // 0 means no upper limit.
  expect(readCostDraft({ ...zero, feeMin: '100', feeMax: '0' }).ok).toBe(true)
})
