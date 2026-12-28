import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { LatestSchema, PricesSchema } from '../src/domain/contract.ts'
import { makeExample } from './make-example.ts'

const SYMBOLS = [
  'ALFA',
  'BETA',
  'GAMMA',
  'DELTA',
  'EPSILON',
  'ZETA',
  'ETA',
  'THETA',
  'IOTA',
  'KAPPA',
  'LAMBDA',
  'MU',
]

test('the example fits the contract and has the values the screens expect', () => {
  const { latest, prices } = makeExample()
  const l = LatestSchema.parse(latest)
  const p = PricesSchema.parse(prices)
  const market = l.markets.NSE
  expect(market.signalDate).toBe('2027-01-11')
  expect(market.entryDate).toBe('2027-01-12')
  expect(market.lastExitDate).toEqual({
    5: '2027-01-18',
    10: '2027-01-25',
    20: '2027-02-09',
    40: '2027-03-09',
    60: '2027-04-09',
  })
  expect(market.perSek).toBe(8.832)
  expect([market.beatsPar, l.checkedWithExchange, l.resultsChecked]).toEqual([
    true,
    true,
    true,
  ])
  expect([l.scanned, l.failed]).toEqual([12, []])
  expect(l.rows.map((r) => r.symbol)).toEqual(SYMBOLS)
  expect(p.rows.map((r) => r.symbol)).toEqual(SYMBOLS)
  for (const row of p.rows)
    expect([row.bars.length, row.sessions.length]).toEqual([250, 250])
  expect(market.sessions.indexOf('2027-01-11')).toBe(249)
  expect(market.sessions).toHaveLength(315)
})

test('every run gives the same files, and the committed ones are current', () => {
  const { latest, prices } = makeExample()
  expect(makeExample()).toEqual({ latest, prices })
  const read = (name: string) =>
    JSON.parse(readFileSync(`fixtures/contract/${name}.json`, 'utf8'))
  expect(read('latest')).toEqual(latest)
  expect(read('prices')).toEqual(prices)
})
