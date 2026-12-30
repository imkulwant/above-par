import { describe, expect, it } from 'vitest'
import type { Hold, RecordMonth, RecordPlan } from './contract.ts'
import { MIN_CLOSED, trackRecord } from './trackRecord.ts'

type Status = RecordPlan['status']

let next = 0
/** A plan of ALFA's shape: limit 1012.5, stop 950, target 1075, so ATR 25. */
function plan(
  signalDate: string,
  status: Status,
  r?: number,
  hold: Hold = 20,
): RecordPlan {
  next += 1
  const entryDate = signalDate.replace(
    /-(\d\d)$/,
    (_, d: string) => `-${String(Number(d) + 1).padStart(2, '0')}`,
  )
  const symbol = `S${next}`
  return {
    id: `${entryDate}-${symbol}-${hold}`,
    symbol,
    exchange: 'NSE',
    signalDate,
    entryDate,
    hold,
    rank: 1,
    limit: 1012.5,
    stop: 950,
    target: 1075,
    profit: 0.48,
    par: 0.46,
    status,
    ...(r === undefined ? {} : { r }),
  }
}

/** 30 closed: 14 at +1.25R, 1 at +0.05R and 15 at −1.25R, then the rest. */
function thirty(): RecordPlan[] {
  const results = [
    ...Array<number>(14).fill(1.25),
    0.05,
    ...Array<number>(15).fill(-1.25),
  ]
  // 20 in December, 10 in January, one signal day each.
  return results.map((r, i) =>
    plan(
      i < 20
        ? `2026-12-${String(i + 1).padStart(2, '0')}`
        : `2027-01-${String(i - 19).padStart(2, '0')}`,
      'closed',
      r,
    ),
  )
}

const others = () => [
  plan('2027-01-11', 'waiting'),
  plan('2027-01-08', 'open'),
  plan('2027-01-07', 'not_filled'),
  plan('2027-01-06', 'paused'),
  plan('2027-01-05', 'void'),
  plan('2027-01-04', 'closed', 2, 5),
]

function files(plans: RecordPlan[], days: RecordMonth['days'] = []) {
  const byMonth = new Map<string, RecordMonth>()
  for (const p of plans) {
    const month = p.signalDate.slice(0, 7)
    const file = byMonth.get(month) ?? { plans: [], days: [] }
    file.plans.push(p)
    byMonth.set(month, file)
  }
  for (const day of days) {
    const month = day.signalDate.slice(0, 7)
    const file = byMonth.get(month) ?? { plans: [], days: [] }
    file.days.push(day)
    byMonth.set(month, file)
  }
  return [...byMonth.values()]
}

describe('trackRecord', () => {
  it('compares the predicted chance with what happened', () => {
    const v = trackRecord(files([...thirty(), ...others()]), 20)
    expect(MIN_CLOSED).toBe(30)
    expect(v.total.month).toBeNull()
    expect(v.total.closed).toBe(30)
    expect(v.total.predicted).toBeCloseTo(0.48, 9)
    expect(v.total.par).toBeCloseTo(0.46, 9)
    // 0.05R is less than the cost of 0.06075R, so it is not a profit.
    expect(v.total.actual).toBeCloseTo(14 / 30, 9)
    expect(v.total.averageR).toBeCloseTo(-0.10075, 9)
    expect(v.total.enough).toBe(true)
    expect(v.counts).toEqual({
      waiting: 1,
      open: 1,
      notFilled: 1,
      paused: 1,
      void: 1,
    })
  })

  it('gives each month of signal days its own line, newest first', () => {
    const v = trackRecord(files([...thirty(), ...others()]), 20)
    expect(v.months.map((m) => [m.month, m.closed, m.enough])).toEqual([
      ['2027-01', 10, false],
      ['2026-12', 20, false],
    ])
  })

  it('needs 30 closed plans', () => {
    const oneClosedLess = files([...thirty().slice(1), ...others()])
    expect(trackRecord(oneClosedLess, 20).total.enough).toBe(false)
    expect(trackRecord(oneClosedLess, 20).total.closed).toBe(29)
  })

  it('counts only the holding time asked for', () => {
    const v = trackRecord(files([...thirty(), ...others()]), 5)
    expect(v.total.closed).toBe(1)
    expect(v.counts).toEqual({
      waiting: 0,
      open: 0,
      notFilled: 0,
      paused: 0,
      void: 0,
    })
  })

  it('is empty without files', () => {
    expect(trackRecord([], 20)).toMatchObject({
      months: [],
      against: null,
      total: { closed: 0, enough: false, predicted: 0, actual: 0, averageR: 0 },
    })
  })

  it('compares the top 10 with all stocks over the same signal days', () => {
    const plans = thirty()
    // Rows in `days` for the first two December days only, and one for a
    // day without a closed plan, which is left out on both sides.
    const days = [
      {
        signalDate: '2026-12-01',
        exchange: 'NSE' as const,
        hold: 20 as const,
        averageR: 0.02,
        profitRate: 0.47,
      },
      {
        signalDate: '2026-12-02',
        exchange: 'NSE' as const,
        hold: 20 as const,
        averageR: -0.04,
        profitRate: 0.43,
      },
      {
        signalDate: '2026-11-30',
        exchange: 'NSE' as const,
        hold: 20 as const,
        averageR: 0.5,
        profitRate: 0.9,
      },
      {
        signalDate: '2026-12-01',
        exchange: 'NSE' as const,
        hold: 5 as const,
        averageR: 0.9,
        profitRate: 0.9,
      },
    ]
    const v = trackRecord(files(plans, days), 20)
    expect(v.against).not.toBeNull()
    expect(v.against!.days).toBe(2)
    // The two top plans of those days both made 1.25R before costs.
    expect(v.against!.topAverageR).toBeCloseTo(1.25 - 0.06075, 9)
    expect(v.against!.topProfitRate).toBeCloseTo(1, 9)
    expect(v.against!.allAverageR).toBeCloseTo(-0.01, 9)
    expect(v.against!.allProfitRate).toBeCloseTo(0.45, 9)
  })

  it('counts a plan that is in two files once', () => {
    const plans = thirty()
    const twice = [...files(plans), { plans: plans.slice(0, 5), days: [] }]
    expect(trackRecord(twice, 20).total.closed).toBe(30)
  })
})
