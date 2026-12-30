// Updated chances for an open trade: the rest of the trade is replayed 2,000
// times with the stock's own recent days, drawn at random. The same algorithm
// as engine/swing/replay.py, to the letter: fixtures/replay/cases.json holds
// both languages to the same numbers. FNV-1a seeds mulberry32, so the same
// key always gives the same odds.
import { tradeSessions } from './advice.ts'
import type { MarketInfo, Odds, PriceRow } from './contract.ts'
import { follow, type RuleBar, type RulePlan } from './rule.ts'
import type { Trade } from './types.ts'

const RUNS = 2000
const HISTORY = 250
const EXTRA = 5

/** FNV-1a, 32 bit, over the UTF-8 bytes. */
export function seedOf(text: string): number {
  let h = 2166136261
  for (const byte of new TextEncoder().encode(text))
    h = Math.imul(h ^ byte, 16777619) >>> 0
  return h
}

/** mulberry32: numbers from 0 up to, but not including, 1. */
export function randomFrom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0
    t = (t ^ ((t + (Math.imul(t ^ (t >>> 7), t | 61) >>> 0)) >>> 0)) >>> 0
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Linear between the closest ranks, like numpy's default. */
function percentile(values: readonly number[], p: number): number {
  const position = (p / 100) * (values.length - 1)
  const low = Math.floor(position)
  const high = Math.min(low + 1, values.length - 1)
  return values[low]! + (values[high]! - values[low]!) * (position - low)
}

export interface ReplayInput {
  plan: RulePlan
  fill: number
  /** The real sessions from the entry session on. */
  sessions: readonly (RuleBar | null)[]
  /** The real bars up to the last of the sessions, oldest first. */
  history: readonly RuleBar[]
  /** `<planId>|<date of the last session>` */
  key: string
  runs?: number
}

export function replay({
  plan,
  fill,
  sessions,
  history,
  key,
  runs = RUNS,
}: ReplayInput): Odds {
  const draw = randomFrom(seedOf(key))
  const m = Math.min(HISTORY, history.length - 1)
  const recent = history.slice(-m - 1)
  // Each day as logarithms of its open, high, low and close to the close before.
  const logs = recent
    .slice(1)
    .map((bar, i) =>
      [bar.open, bar.high, bar.low, bar.close].map((price) =>
        Math.log(price / recent[i]!.close),
      ),
    )
  // The stock's average move is taken out, so last year's trend is not projected.
  const drift = logs.reduce((sum, entry) => sum + entry[3]!, 0) / m
  const steps = logs.map((entry) => entry.map((value) => value - drift))
  const count = plan.hold + EXTRA - sessions.length
  const start = history.at(-1)!.close

  const reasons: string[] = []
  const rs: number[] = []
  for (let run = 0; run < runs; run++) {
    let p = start
    const all: (RuleBar | null)[] = [...sessions]
    for (let j = 0; j < count; j++) {
      const [o, h, l, c] = steps[Math.floor(draw() * m)]!
      const bar: RuleBar = {
        date: `+${j + 1}`,
        open: p * Math.exp(o!),
        high: p * Math.exp(h!),
        low: p * Math.exp(l!),
        close: p * Math.exp(c!),
        volume: 1,
      }
      all.push(bar)
      p = bar.close
    }
    const outcome = follow(plan, all, fill)
    if (outcome.status === 'closed') {
      reasons.push(outcome.reason!)
      rs.push(outcome.r!)
    } else {
      const last = all.findLast((bar) => bar !== null)!
      reasons.push('time')
      rs.push((last.close - fill) / (2 * plan.atr))
    }
  }

  const share = (reason: string) =>
    reasons.filter((r) => r === reason).length / runs
  const timed = rs.filter((_, i) => reasons[i] === 'time').sort((a, b) => a - b)
  const won = rs.filter((r) => r > 0).length / runs
  return {
    target: share('target'),
    stop: share('stop'),
    time: share('time'),
    timeQ:
      timed.length > 0
        ? Array.from({ length: 11 }, (_, i) => percentile(timed, i * 10))
        : Array.from({ length: 11 }, () => 0),
    avgR: rs.reduce((sum, r) => sum + r, 0) / runs,
    se: Math.sqrt((won * (1 - won)) / runs),
  }
}

/**
 * What `replay` needs for an open trade: its sessions so far and the
 * stock's bars up to the list. null when there is nothing left to replay:
 * not bought, before the entry session, or past the last day.
 */
export function replayInputFor(
  t: Trade,
  market: MarketInfo,
  prices: PriceRow,
): ReplayInput | null {
  if (t.status !== 'open' || t.fill === null) return null
  const sessions = tradeSessions(t, market, prices)
  if (sessions.length === 0 || sessions.length >= t.plan.hold) return null
  const history: RuleBar[] = []
  prices.sessions.forEach((date, i) => {
    const bar = prices.bars[i]
    if (!bar || date > market.signalDate) return
    const [open, high, low, close, volume] = bar
    // A day without a price has no ratio to the close before.
    if (close > 0) history.push({ date, open, high, low, close, volume })
  })
  if (history.length < 2) return null
  return {
    plan: t.plan,
    fill: t.fill,
    sessions,
    history,
    key: `${t.planId}|${market.signalDate}`,
  }
}
