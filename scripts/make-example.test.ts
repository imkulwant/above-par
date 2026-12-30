import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import {
  CompaniesSchema,
  LatestSchema,
  PricesSchema,
  RecordSchema,
} from '../src/domain/contract.ts'
import { trackRecord } from '../src/domain/trackRecord.ts'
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

test('the example companies show every case the Company tab handles', () => {
  const example = makeExample()
  const latest = LatestSchema.parse(example.latest)
  const c = CompaniesSchema.parse(example.companies)
  const rows = new Map(c.rows.map((row) => [row.symbol, row]))
  expect([...rows.keys()]).toEqual([
    'ALFA',
    'BETA',
    'GAMMA',
    'DELTA',
    'EPSILON',
    'ZETA',
    'ETA',
  ])
  const alfa = rows.get('ALFA')!
  expect(alfa.figures.revenue).toEqual({
    value: 873_050_000_000,
    periodEnd: '2026-03-31',
    period: 'year',
  })
  expect(Object.values(alfa.figures).every((f) => 'value' in f)).toBe(true)
  expect(alfa.grades).toEqual({
    price: 'B',
    growth: 'A',
    profitability: 'B',
    health: 'D',
    overall: 'B',
  })
  expect(latest.rows.find((r) => r.symbol === 'ALFA')?.news).toHaveLength(2)

  const beta = rows.get('BETA')!.figures
  expect('value' in beta.netIncome && beta.netIncome.value < 0).toBe(true)
  expect(beta.priceToEarnings).toEqual({ missing: 'noProfit' })
  const gamma = Object.values(rows.get('GAMMA')!.figures)
  expect(
    gamma.filter((f) => 'missing' in f && f.missing === 'negativeEquity'),
  ).toHaveLength(3)
  expect(rows.get('DELTA')).toMatchObject({ kind: 'lender', group: 'Lenders' })
  expect(rows.get('EPSILON')).toMatchObject({
    kind: 'insurer',
    group: 'Financial companies',
  })
  expect(rows.get('EPSILON')!.grades.health).toBeUndefined()
  expect(rows.get('EPSILON')!.grades.overall).toBeDefined()
  expect(rows.get('ZETA')!.reportedIn).toBe('USD')
  const eta = rows.get('ETA')!
  expect(
    Object.entries(eta.figures)
      .filter(([, f]) => 'value' in f)
      .map(([key]) => key),
  ).toEqual(['marketValue'])
  expect(eta.grades).toEqual({})
  // The lender and the insurer are financial companies in the list too.
  for (const symbol of ['DELTA', 'EPSILON'])
    expect(latest.rows.find((r) => r.symbol === symbol)?.industry).toBe(
      'Financial Services',
    )
})

test('the example record is the one of the track record sums', () => {
  const example = makeExample()
  const files = [
    RecordSchema.parse(example['record-2026-12']),
    RecordSchema.parse(example['record-2027-01']),
  ]
  const ids = files.flatMap((f) => f.plans.map((p) => p.id))
  expect(new Set(ids).size).toBe(ids.length)
  for (const [i, month] of ['2026-12', '2027-01'].entries()) {
    expect(files[i]!.plans.every((p) => p.signalDate.startsWith(month))).toBe(
      true,
    )
    expect(files[i]!.days.every((d) => d.signalDate.startsWith(month))).toBe(
      true,
    )
  }
  for (const p of files.flatMap((f) => f.plans))
    if (p.exitDate) expect(p.exitDate <= '2027-01-11').toBe(true)

  const v = trackRecord(files, 20)
  expect(v.total).toMatchObject({ closed: 30, enough: true })
  expect(v.total.predicted).toBeCloseTo(0.48, 9)
  expect(v.total.actual).toBeCloseTo(14 / 30, 9)
  expect(v.total.averageR).toBeCloseTo(-0.10075, 9)
  expect(v.months.map((m) => [m.month, m.closed])).toEqual([
    ['2027-01', 10],
    ['2026-12', 20],
  ])
  expect(v.counts).toEqual({
    waiting: 1,
    open: 1,
    notFilled: 1,
    paused: 1,
    void: 1,
  })
  expect(v.against).toMatchObject({ days: 25 })
  expect(v.against!.allAverageR).toBeCloseTo(-0.02, 9)
  expect(trackRecord(files, 5).total.closed).toBe(1)
})

test('every run gives the same files, and the committed ones are current', () => {
  const example = makeExample()
  expect(makeExample()).toEqual(example)
  const read = (name: string) =>
    JSON.parse(readFileSync(`fixtures/contract/${name}.json`, 'utf8'))
  for (const [name, value] of Object.entries(example))
    expect(read(name)).toEqual(value)
})

test('the later example is an evening without the results calendar', () => {
  const l = LatestSchema.parse(makeLater().latest)
  expect(l.resultsChecked).toBe(false)
  // Without the calendar the scan names no date: it never guesses one.
  expect(l.rows.filter((row) => row.resultsOn)).toEqual([])
  expect(LatestSchema.parse(makeExample().latest).resultsChecked).toBe(true)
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
