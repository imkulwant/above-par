import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { LatestSchema, PricesSchema } from '../src/domain/contract.ts'
import { makeExample, makeLater, UNCHANGED } from './make-example.ts'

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

test('the later example is four sessions on, with ALFA reaching its target', () => {
  const l = LatestSchema.parse(makeLater().latest)
  const p = PricesSchema.parse(makeLater().prices)
  const market = l.markets.NSE
  expect([market.signalDate, market.entryDate, market.beatsPar]).toEqual([
    '2027-01-15',
    '2027-01-18',
    false,
  ])
  expect(market.sessions.indexOf('2027-01-15')).toBe(249)
  const alfa = p.rows.find((r) => r.symbol === 'ALFA')!
  expect(alfa.sessions.slice(-4)).toEqual([
    '2027-01-12',
    '2027-01-13',
    '2027-01-14',
    '2027-01-15',
  ])
  expect(alfa.bars.slice(-4).map((bar) => bar.slice(0, 4))).toEqual([
    [1010, 1015, 1000, 1005],
    [1000, 1010, 990, 1005],
    [1000, 1010, 990, 1005],
    [1040, 1080, 1035, 1070],
  ])
  for (const row of p.rows)
    expect([row.bars.length, row.sessions.length]).toEqual([250, 250])
  // The sessions both lists share have the same bars.
  const before = makeExample().prices.rows[1]!
  const after = makeLater().prices.rows[1]!
  expect(after.bars.slice(0, 246)).toEqual(before.bars.slice(4))
})

test('the committed later files are current', () => {
  const read = (folder: string, name: string) =>
    JSON.parse(readFileSync(`fixtures/${folder}/${name}.json`, 'utf8'))
  const { latest, prices } = makeLater()
  expect(read('contract-later', 'latest')).toEqual(latest)
  expect(read('contract-later', 'prices')).toEqual(prices)
  for (const name of UNCHANGED)
    expect(read('contract-later', name)).toEqual(read('contract', name))
})
