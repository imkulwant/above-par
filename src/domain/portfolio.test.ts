import { expect, test } from 'vitest'
import { exampleTrade } from '../test/exampleTrade.ts'
import { freeCash, portfolio } from './portfolio.ts'
import type { Holding, Trade } from './types.ts'

const NO_COSTS = {
  feePct: 0,
  feeFixed: 0,
  feePerShare: 0,
  feeMin: 0,
  feeMax: 0,
  feeTaxPct: 0,
  buyPct: 0,
  sellPct: 0,
  sellFixed: 0,
  fxPct: 0,
  spreadPct: 0,
  holdPct: 0,
  feeCurrency: 'trade' as const,
}

/** Open, real: 100 shares at 1,000, stop 950, ₹100 a side. */
const alfa: Trade = {
  ...exampleTrade,
  shares: 100,
  fill: 1000,
  fxAtBuy: 0.12,
  costs: { ...NO_COSTS, feeFixed: 100 },
}

const holding = (change: Partial<Holding>): Holding => ({
  id: 'h',
  symbol: null,
  name: 'Holding',
  quantity: 1,
  averagePrice: 1,
  currency: 'SEK',
  sector: 'Funds',
  buyDate: '2026-06-01',
  fxAtBuy: 1,
  typedPrice: null,
  typedPriceDate: null,
  updatedAt: 0,
  ...change,
})

const input = {
  trades: [alfa],
  holdings: [
    holding({
      id: 'funds',
      name: 'Index fund',
      quantity: 50,
      averagePrice: 200,
      typedPrice: 220,
      typedPriceDate: '2027-01-08',
    }),
    holding({
      id: 'tech',
      name: 'US software',
      quantity: 10,
      averagePrice: 100,
      currency: 'USD',
      sector: 'Technology',
      fxAtBuy: 10,
      typedPrice: 120,
      typedPriceDate: '2027-01-08',
    }),
  ],
  closes: { ALFA: { price: 1100, date: '2027-01-11' } },
  industries: { ALFA: 'Capital Goods' },
  perSek: 8,
  rates: { USD: { sek: 9.4, date: '2027-01-11' } },
}

test('the hand-made portfolio adds up', () => {
  const p = portfolio('real', input)
  expect(p.valueSek).toBeCloseTo(36030, 6)
  expect(p.valueInr).toBeCloseTo(288240, 6)
  expect(p.profitSek).toBeCloseTo(4005, 6)
  expect(p.fromRateSek).toBeCloseTo(-100, 6)
  expect(
    p.byCurrency.map((c) => [c.name, Math.round(c.share * 1000) / 10]),
  ).toEqual([
    ['INR', 38.2],
    ['USD', 31.3],
    ['SEK', 30.5],
  ])
  expect(p.riskSek).toBeCloseTo(650, 6)
  expect(p.withoutStop).toHaveLength(2)
  expect(p.positions.find((x) => x.id === alfa.id)).toMatchObject({
    sector: 'Capital Goods',
    priceDate: '2027-01-11',
  })
  // Holdings are always real.
  expect(portfolio('paper', input).positions).toEqual([])
})

test('a position without a rate is left out and named', () => {
  const p = portfolio('real', { ...input, rates: {} })
  expect(p.missingRate).toEqual(['US software'])
  expect(p.valueSek).toBeCloseTo(24750, 6)
  // It still has no stop, so it is still listed under "Without a stop".
  expect(p.withoutStop).toHaveLength(2)
  expect(p.withoutStop).toContain('US software')
})

test('free cash is the account less the trades of that kind', () => {
  expect(freeCash('real', [exampleTrade], 500000)).toBeCloseTo(422137.687, 3)
  // The example trade is a real one.
  expect(freeCash('paper', [exampleTrade], 500000)).toBe(500000)
  // An order counts at its limit, and the cash is never below 0.
  const ordered = { ...exampleTrade, status: 'ordered' as const, fill: null }
  expect(freeCash('real', [ordered], 500000)).toBeCloseTo(
    500000 - 77 * 1012.5 - 77 * 1012.5 * 0.001187,
    3,
  )
  expect(freeCash('real', [exampleTrade], 1000)).toBe(0)
})
