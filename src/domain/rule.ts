// The trade rule swing-v1 on the device: a copy of `follow` in
// engine/swing/trade.py, step for step. Both pass fixtures/rule/cases.json.
// If they ever differ, the Python version and docs/PLAN.md decide.
import type { Hold } from './contract.ts'

/** The stop and the target are checked from this session on. The entry day is session 1. */
export const FIRST_SALE = 3

export interface RuleBar {
  date: string
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface RulePlan {
  limit: number
  stop: number
  target: number
  atr: number
  hold: Hold
}

export interface RuleOutcome {
  status: 'waiting' | 'not_filled' | 'open' | 'closed'
  fill: number | null
  exit: number | null
  exitDate: string | null
  reason: 'target' | 'stop' | 'time' | null
  r: number | null
  session: number
}

type Reason = NonNullable<RuleOutcome['reason']>

/** null for a session without a price. One price without trades is no trading either. */
function priced(bar: RuleBar | null): RuleBar | null {
  if (
    bar === null ||
    (bar.volume === 0 &&
      bar.open === bar.high &&
      bar.high === bar.low &&
      bar.low === bar.close)
  )
    return null
  return bar
}

/** Locked at its daily price limit all day: one single price, with trades. */
export function isLocked(bar: RuleBar): boolean {
  return bar.open === bar.high && bar.high === bar.low && bar.low === bar.close
}

const outcome = (
  status: RuleOutcome['status'],
  session: number,
  fill: number | null = null,
): RuleOutcome => ({
  status,
  fill,
  exit: null,
  exitDate: null,
  reason: null,
  r: null,
  session,
})

/**
 * What the plan did. `sessions[0]` is the entry session, null a session
 * without a price. `filledAt` is a real purchase price, which replaces the fill.
 */
export function follow(
  plan: RulePlan,
  sessions: readonly (RuleBar | null)[],
  filledAt?: number,
): RuleOutcome {
  if (sessions.length === 0) return outcome('waiting', 0)

  let fill: number
  if (filledAt !== undefined) {
    fill = filledAt
  } else {
    const first = priced(sessions[0] ?? null)
    if (first === null || isLocked(first)) return outcome('not_filled', 1)
    if (first.open <= plan.limit) fill = first.open
    else if (first.low <= plan.limit) fill = plan.limit
    else return outcome('not_filled', 1)
  }

  const closed = (
    price: number,
    bar: RuleBar,
    reason: Reason,
    n: number,
  ): RuleOutcome => ({
    status: 'closed',
    fill,
    exit: price,
    exitDate: bar.date,
    reason,
    r: (price - fill) / (2 * plan.atr),
    session: n,
  })

  // A sale that waits for the next session that can trade.
  let waiting: { at: 'open' | 'close'; reason: Reason } | null = null
  for (let n = 1; n <= sessions.length; n++) {
    const bar = priced(sessions[n - 1] ?? null)
    if (bar === null) {
      if (n >= plan.hold && waiting === null)
        waiting = { at: 'close', reason: 'time' }
      continue
    }
    const locked = isLocked(bar)
    if (waiting !== null && !locked)
      return closed(
        waiting.at === 'open' ? bar.open : bar.close,
        bar,
        waiting.reason,
        n,
      )
    if (n >= FIRST_SALE && waiting === null) {
      if (locked) {
        if (bar.close <= plan.stop) waiting = { at: 'open', reason: 'stop' }
        else if (bar.close >= plan.target)
          waiting = { at: 'open', reason: 'target' }
      } else if (bar.open <= plan.stop) return closed(bar.open, bar, 'stop', n)
      else if (bar.open >= plan.target)
        return closed(bar.open, bar, 'target', n)
      else if (bar.low <= plan.stop) return closed(plan.stop, bar, 'stop', n)
      else if (bar.high >= plan.target)
        return closed(plan.target, bar, 'target', n)
    }
    if (n >= plan.hold) {
      if (locked)
        waiting = { at: 'open', reason: waiting ? waiting.reason : 'time' }
      else return closed(bar.close, bar, 'time', n)
    }
  }
  return outcome('open', sessions.length, fill)
}

/** Room for float noise, such as 1012.5 / 0.1 = 10124.999999999998. */
const EPSILON = 1e-9

/** A whole number of ticks, as `round_to` in engine/swing/ticks.py: 'nearest' rounds halves up. */
export function roundToTick(
  price: number,
  tick: number,
  mode: 'nearest' | 'down' | 'up',
): number {
  const steps = price / tick
  const count =
    mode === 'nearest'
      ? Math.floor(steps + 0.5 + EPSILON)
      : mode === 'down'
        ? Math.floor(steps + EPSILON)
        : Math.ceil(steps - EPSILON)
  return Math.round(count * tick * 100) / 100
}
