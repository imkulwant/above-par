import { describe, expect, test } from 'vitest'
import cases from '../../fixtures/replay/cases.json'
import type { Hold, Odds } from './contract.ts'
import latest from '../../fixtures/contract/latest.json'
import prices from '../../fixtures/contract/prices.json'
import { exampleTrade } from '../test/exampleTrade.ts'
import { LatestSchema, PricesSchema } from './contract.ts'
import { randomFrom, replay, replayInputFor, seedOf } from './replay.ts'
import type { RuleBar, RulePlan } from './rule.ts'

interface ReplayCase {
  name: string
  plan: Omit<RulePlan, 'hold'> & { hold: number }
  fill: number
  sessions: (RuleBar | null)[]
  history: RuleBar[]
  key: string
  runs: number
  expected: Odds
}

const inputOf = (c: ReplayCase) => ({
  plan: { ...c.plan, hold: c.plan.hold as Hold },
  fill: c.fill,
  sessions: c.sessions,
  history: c.history,
  key: c.key,
  runs: c.runs,
})

describe('fixtures/replay/cases.json, shared with engine/swing/replay.py', () => {
  test.each(cases as ReplayCase[])('$name', (c) => {
    const o = replay(inputOf(c))
    for (const k of ['target', 'stop', 'time', 'avgR', 'se'] as const)
      expect(o[k], k).toBeCloseTo(c.expected[k], 6)
    expect(o.timeQ).toHaveLength(11)
    o.timeQ.forEach((q, i) => expect(q).toBeCloseTo(c.expected.timeQ[i]!, 6))
  })
})

test('the random numbers', () => {
  expect(seedOf('foobar')).toBe(3214735720)
  expect(randomFrom(0)()).toBeCloseTo(0.26642920868471265, 15)
})

test('the same key gives the same answer, and the shares add up to 1', () => {
  const input = inputOf(cases[0] as ReplayCase)
  expect(replay(input)).toEqual(replay(input))
  const o = replay(input)
  expect(o.target + o.stop + o.time).toBeCloseTo(1, 12)
})

test('one replay of 2,000 runs takes well under 200 ms', () => {
  const input = inputOf(cases[0] as ReplayCase)
  const start = performance.now()
  replay({ ...input, runs: 2000 })
  expect(performance.now() - start).toBeLessThan(200)
})

test('an open trade is replayed from its sessions and the bars of the stock', () => {
  const market = LatestSchema.parse(latest).markets.NSE
  const alfa = PricesSchema.parse(prices).rows.find((r) => r.symbol === 'ALFA')!
  // Entered on Fri 8 Jan: two sessions in the list of 11 Jan.
  const t = {
    ...exampleTrade,
    plan: { ...exampleTrade.plan, entryDate: '2027-01-08' },
  }
  const input = replayInputFor(t, market, alfa)!
  expect(input.sessions.map((b) => b?.date)).toEqual([
    '2027-01-08',
    '2027-01-11',
  ])
  expect(input.history).toHaveLength(250)
  expect(input.history.at(-1)!.date).toBe('2027-01-11')
  expect([input.fill, input.key]).toEqual([
    1010,
    '2027-01-12-ALFA-20|2027-01-11',
  ])
  // Not yet bought, before the entry session, or past the last day: no replay.
  expect(replayInputFor({ ...t, status: 'ordered' }, market, alfa)).toBeNull()
  expect(replayInputFor(exampleTrade, market, alfa)).toBeNull()
  expect(
    replayInputFor(
      { ...t, plan: { ...t.plan, hold: 5, entryDate: '2027-01-04' } },
      market,
      alfa,
    ),
  ).toBeNull()
})
