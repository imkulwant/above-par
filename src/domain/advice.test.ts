import { describe, expect, test } from 'vitest'
import latest from '../../fixtures/contract/latest.json'
import { exampleTrade } from '../test/exampleTrade.ts'
import {
  adviceFor,
  applySplits,
  compareTrades,
  tradeSessions,
  type Advice,
} from './advice.ts'
import type { MarketInfo, PriceRow } from './contract.ts'
import type { Trade } from './types.ts'

type Bar5 = [number, number, number, number, number]

// The real NSE calendar of the example data, from the entry session on.
const SESSIONS = latest.markets.NSE.sessions
const FROM = SESSIONS.indexOf('2027-01-12')
const q: Bar5 = [1000, 1010, 990, 1005, 1000]
const times = (n: number): Bar5[] => Array.from({ length: n }, () => q)

/** The list made after the last of `bars`, and the prices of ALFA up to it. */
function market(
  bars: Bar5[],
  extra: Partial<PriceRow> = {},
): [MarketInfo, PriceRow] {
  const signalDate = SESSIONS[FROM + bars.length - 1]!
  return [
    { ...latest.markets.NSE, signalDate } as MarketInfo,
    {
      symbol: 'ALFA',
      exchange: 'NSE',
      sessions: SESSIONS.slice(FROM, FROM + bars.length),
      bars,
      splits: [],
      dividends: [],
      breaks: [],
      ...extra,
    },
  ]
}

/** 14:00 in Stockholm, in winter. */
const at = (date: string, time = '14:00') =>
  Date.parse(`${date}T${time}:00+01:00`)
/** 14:00 on the last session of the list. */
const after = ([m]: [MarketInfo, PriceRow]) => at(m.signalDate)

const ordered: Trade = {
  ...exampleTrade,
  status: 'ordered',
  fill: null,
  fillDate: null,
}
const open = exampleTrade
const confirmed: Trade = {
  ...exampleTrade,
  exitsSetAt: at('2027-01-13', '18:00'),
}

function advise(t: Trade, bars: Bar5[], resultsOn?: string): Advice {
  const m = market(bars)
  return adviceFor(t, ...m, after(m), resultsOn)
}

const SET_EXITS =
  'Set your standing sell order now: stop ₹950.00, target ₹1,075.00, 77 shares.'
const NO_EXIT_YET = 'You cannot sell yet. The stop starts on Thu 14 Jan.'

describe('the exit table', () => {
  test('ordered, before the entry session closes', () => {
    const m = market([])
    expect(adviceFor(ordered, ...m, at('2027-01-11'))).toMatchObject({
      kind: 'place_order',
      text: 'Buy at ₹1,012.50 or less, delivery, next session only.',
      day: 0,
    })
  })
  test('ordered, the entry session has closed but the list is older', () => {
    const m = market([])
    expect(adviceFor(ordered, ...m, at('2027-01-12', '11:00'))).toMatchObject({
      kind: 'ask_bought',
      text: 'Did you buy Alfa Industries?',
      asks: 'bought',
      price: null,
    })
  })
  test('ordered, with the entry session in the list', () => {
    expect(advise(ordered, [q])).toMatchObject({
      kind: 'ask_bought',
      price: 1000,
      since: '2027-01-12',
    })
  })
  test('ordered, the price never came down to the limit', () => {
    expect(advise(ordered, [[1020, 1030, 1012.6, 1025, 1000]])).toMatchObject({
      kind: 'not_filled',
      text: 'Not bought. Do not chase it.',
    })
  })
  test('open, sessions 1 and 2', () => {
    expect(advise(open, times(1))).toMatchObject({
      kind: 'no_exit_yet',
      text: NO_EXIT_YET,
      day: 1,
    })
    expect(advise(open, times(2))).toMatchObject({
      kind: 'set_exits',
      text: SET_EXITS,
      asks: 'exits_set',
    })
    expect(advise(confirmed, times(2))).toMatchObject({
      kind: 'no_exit_yet',
      text: NO_EXIT_YET,
    })
  })
  test('hold, with results within three sessions', () => {
    expect(advise(confirmed, times(6))).toMatchObject({
      kind: 'hold',
      text: 'Hold, day 6 of 20.',
      day: 6,
      earnings: null,
    })
    expect(advise(confirmed, times(6), '2027-01-22').earnings).toBe(
      'Results on Fri 22 Jan. Decide: sell before the report, or accept a jump past your stop.',
    )
    expect(advise(confirmed, times(6), '2027-01-25').earnings).toBeNull()
  })
  test('the stop and the target', () => {
    expect(
      advise(confirmed, [...times(3), [1000, 1005, 949, 960, 1000]]),
    ).toMatchObject({
      kind: 'exit_stop',
      text: 'The price reached your stop. Did your broker sell?',
      ifNo: 'Place a sell order for the next opening now.',
      asks: 'sold',
      since: '2027-01-15',
      price: 950,
    })
    expect(
      advise(confirmed, [...times(3), [1040, 1080, 1035, 1070, 1000]]),
    ).toMatchObject({
      kind: 'exit_target',
      text: 'The price reached your target. Did your broker sell?',
      ifNo: 'Sell at the next opening.',
      asks: 'sold',
      price: 1075,
    })
  })
  test('locked below the stop, then sold at the next open', () => {
    const locked: Bar5 = [940, 940, 940, 940, 300]
    expect(advise(confirmed, [...times(3), locked])).toMatchObject({
      kind: 'exit_locked',
      text: 'There may be no buyers today. Place the sell order again for the next session, and expect a lower price.',
    })
    expect(
      advise(confirmed, [...times(3), locked, [920, 930, 915, 925, 1000]]),
    ).toMatchObject({ kind: 'exit_stop', since: '2027-01-18', price: 920 })
  })
  test('the last day', () => {
    expect(advise(confirmed, times(19))).toMatchObject({
      kind: 'exit_time',
      text: 'Sell in the next session, before 11:00, and cancel your standing order.',
      asks: null,
    })
    expect(advise(confirmed, times(20))).toMatchObject({
      kind: 'exit_time',
      text: 'Tue 9 Feb was the last day. Did you sell?',
      ifNo: 'Sell at the next opening, and cancel your standing order.',
      asks: 'sold',
    })
  })
  test('a broken price pauses the advice', () => {
    const m = market(times(3), { breaks: ['2027-01-14'] })
    expect(adviceFor(confirmed, ...m, after(m))).toMatchObject({
      kind: 'paused',
      text: 'Check the new prices at your broker before doing anything.',
    })
  })
})

test('the app was not opened for several days: the first exit counts', () => {
  const m = market([
    q,
    q,
    q,
    [1000, 1005, 949, 960, 1000],
    q,
    q,
    [1000, 1080, 990, 1070, 1000],
  ])
  expect(adviceFor(open, ...m, after(m))).toMatchObject({
    kind: 'exit_stop',
    since: '2027-01-15',
    price: 950,
  })
})

test('a 1:1 bonus issue rescales the trade once, and asks for new exits', () => {
  const [, prices] = market(times(6))
  const row = { ...prices, splits: [{ date: '2027-01-18', ratio: 2 }] }
  const t = applySplits(confirmed, row, 0.05)
  expect(t).toMatchObject({
    shares: 154,
    fill: 505,
    exitsSetAt: null,
    splitsApplied: ['2027-01-18'],
  })
  expect(t.plan).toMatchObject({
    limit: 506.25,
    stop: 475,
    target: 537.5,
    atr: 12.5,
    tick: 0.05,
  })
  expect(applySplits(t, row, 0.05)).toEqual(t)
  // A split before the signal is already in the plan's prices.
  const old = { ...prices, splits: [{ date: '2027-01-04', ratio: 2 }] }
  expect(applySplits(confirmed, old, 0.05)).toEqual(confirmed)
})

test('a dividend above 2% asks again with the same prices, a smaller one does not', () => {
  const withDividend = (date: string, amount: number) => {
    const m = market(times(6), { dividends: [{ date, amount }] })
    return adviceFor(confirmed, ...m, after(m))
  }
  expect(withDividend('2027-01-18', 21).text).toBe(SET_EXITS)
  // 1.99% of the close before, 1,005.
  expect(withDividend('2027-01-18', 20).kind).toBe('hold')
})

test('a last session in July is sold before 12:00', () => {
  const july = ['2027-07-01', '2027-07-02', '2027-07-05', '2027-07-06']
  const m: MarketInfo = {
    ...(latest.markets.NSE as MarketInfo),
    signalDate: '2027-07-06',
    sessions: [...july, '2027-07-07', '2027-07-08'],
  }
  const prices: PriceRow = {
    symbol: 'ALFA',
    exchange: 'NSE',
    sessions: july,
    bars: times(4),
    splits: [],
    dividends: [],
    breaks: [],
  }
  const t: Trade = {
    ...confirmed,
    plan: {
      ...confirmed.plan,
      hold: 5,
      signalDate: '2027-06-30',
      entryDate: '2027-07-01',
      lastExitDate: '2027-07-07',
    },
  }
  expect(adviceFor(t, m, prices, at('2027-07-06', '15:00')).text).toBe(
    'Sell in the next session, before 12:00, and cancel your standing order.',
  )
})

test('the sessions of a trade run from the entry to the list, with gaps as null', () => {
  const [m, prices] = market([q, [0, 0, 0, 0, 0], q])
  const missing = {
    ...prices,
    sessions: prices.sessions.filter((_, i) => i !== 1),
    bars: [q, q],
  }
  expect(tradeSessions(open, m, missing).map((b) => b?.date ?? null)).toEqual([
    '2027-01-12',
    null,
    '2027-01-14',
  ])
  expect(tradeSessions(open, m, prices)[1]).toBeNull()
  expect(tradeSessions(open, m, undefined)).toEqual([null, null, null])
})

test('questions first, then the standing order, then the nearest last day', () => {
  const item = (id: string, asks: Advice['asks'], lastExitDate: string) => ({
    trade: { ...open, id, plan: { ...open.plan, lastExitDate } },
    advice: { ...advise(confirmed, times(6)), asks },
  })
  const items = [
    item('late', null, '2027-02-10'),
    item('soon', null, '2027-02-01'),
    item('exits', 'exits_set', '2027-03-01'),
    item('sold', 'sold', '2027-03-02'),
    item('bought', 'bought', '2027-03-03'),
  ]
  expect(items.sort(compareTrades).map((i) => i.trade.id)).toEqual([
    'sold',
    'bought',
    'exits',
    'soon',
    'late',
  ])
})
