import type { Hold, RecordMonth, RecordPlan } from './contract.ts'

// Whether the published chances came true: the plans the nightly run
// recorded, followed by the rule's own prices. `r` is before costs; the
// record's `profit`, `par`, `averageR` and `profitRate` are after a fixed
// 0.15% per side.

/** Fewer closed plans than this say too little to show a rate. */
export const MIN_CLOSED = 30
/** The record's fixed cost of a purchase or a sale. */
export const SIDE_COST = 0.0015
/** The stop is 2 ATR under the close and the target 3 ATR over it: 5 ATR apart. */
const ATR_BETWEEN_STOP_AND_TARGET = 5

export interface RecordLine {
  /** `YYYY-MM` of the signal days, or null for all of them. */
  month: string | null
  closed: number
  /** The average chance of a profit that was published. */
  predicted: number
  par: number
  /** The share that made a profit after costs. */
  actual: number
  /** After costs. */
  averageR: number
  enough: boolean
}

export interface RecordView {
  total: RecordLine
  /** Newest first. */
  months: RecordLine[]
  counts: {
    waiting: number
    open: number
    notFilled: number
    paused: number
    void: number
  }
  /** The top 10 and all stocks over the same signal days, or null without any. */
  against: {
    days: number
    topAverageR: number
    allAverageR: number
    topProfitRate: number
    allProfitRate: number
  } | null
}

/** A purchase and a sale at 0.15% each, in R, as in the engine. */
export function costR(plan: Pick<RecordPlan, 'limit' | 'stop' | 'target'>) {
  const atr = (plan.target - plan.stop) / ATR_BETWEEN_STOP_AND_TARGET
  return (2 * SIDE_COST * plan.limit) / (2 * atr)
}

const average = (values: readonly number[]) =>
  values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length

type Closed = RecordPlan & { r: number }

const isClosed = (p: RecordPlan): p is Closed =>
  p.status === 'closed' && p.r !== undefined

function line(month: string | null, closed: readonly Closed[]): RecordLine {
  const after = closed.map((p) => p.r - costR(p))
  return {
    month,
    closed: closed.length,
    predicted: average(closed.map((p) => p.profit)),
    par: average(closed.map((p) => p.par)),
    actual: average(after.map((r) => (r > 0 ? 1 : 0))),
    averageR: average(after),
    enough: closed.length >= MIN_CLOSED,
  }
}

/** The track record of one holding time, over every record file given. */
export function trackRecord(
  files: readonly RecordMonth[],
  hold: Hold,
): RecordView {
  // A plan is in one file, but count it once even if it were in two.
  const plans = new Map<string, RecordPlan>()
  for (const file of files)
    for (const p of file.plans) if (p.hold === hold) plans.set(p.id, p)
  const all = [...plans.values()]
  const closed = all.filter(isClosed)

  const byMonth = new Map<string, Closed[]>()
  for (const p of all) {
    const month = p.signalDate.slice(0, 7)
    const list = byMonth.get(month) ?? []
    if (isClosed(p)) list.push(p)
    byMonth.set(month, list)
  }
  const months = [...byMonth.keys()]
    .sort()
    .reverse()
    .map((month) => line(month, byMonth.get(month)!))

  const count = (status: RecordPlan['status']) =>
    all.filter((p) => p.status === status).length

  // Only signal days with a row in `days` and a closed top 10 plan, so that
  // both sides cover the same days. Each row and each plan counts once.
  const rows = new Map<string, RecordMonth['days'][number]>()
  for (const file of files)
    for (const day of file.days)
      if (day.hold === hold) rows.set(day.signalDate, day)
  const top = closed.filter((p) => rows.has(p.signalDate))
  const shared = [...new Set(top.map((p) => p.signalDate))].map((day) =>
    rows.get(day)!,
  )
  const against =
    shared.length === 0
      ? null
      : {
          days: shared.length,
          topAverageR: line(null, top).averageR,
          topProfitRate: line(null, top).actual,
          allAverageR: average(shared.map((d) => d.averageR)),
          allProfitRate: average(shared.map((d) => d.profitRate)),
        }

  return {
    total: line(null, closed),
    months,
    counts: {
      waiting: count('waiting'),
      open: count('open'),
      notFilled: count('not_filled'),
      paused: count('paused'),
      void: count('void'),
    },
    against,
  }
}
