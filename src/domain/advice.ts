// What to do with a trade today: the exit table of docs/PLAN.md, "The exit
// strategy", worked out from the trade, the list and the prices. Pure: the
// time is passed in.
import type { MarketInfo, PriceRow } from './contract.ts'
import { formatDay, formatMoney } from './format.ts'
import { sessionAfter, sessionTimes, stockholmTime } from './marketTime.ts'
import {
  FIRST_SALE,
  follow,
  isLocked,
  roundToTick,
  type RuleBar,
} from './rule.ts'
import type { Trade } from './types.ts'

export type AdviceKind =
  | 'place_order'
  | 'ask_bought'
  | 'not_filled'
  | 'set_exits'
  | 'hold'
  | 'no_exit_yet'
  | 'exit_stop'
  | 'exit_target'
  | 'exit_locked'
  | 'exit_time'
  | 'paused'
  /** Sold and recorded: nothing more to do. */
  | 'closed'

export interface Advice {
  kind: AdviceKind
  text: string
  /** What to do when the answer to the question is No. */
  ifNo: string | null
  asks: 'bought' | 'exits_set' | 'sold' | null
  /** The session of the trade, the entry session being 1. 0 before it. */
  day: number
  /** The rule's date and price, used to fill in the form. */
  since: string | null
  price: number | null
  /** The results warning, only beside `hold`. */
  earnings: string | null
}

/** A dividend above this share of the price cancels standing orders. */
const DIVIDEND_SHARE = 0.02
/** Announced results this many sessions ahead are worth a warning. */
const RESULTS_AHEAD = 3

const price = (value: number) => formatMoney(value, 'INR', 2)

/**
 * Every session of the list from the entry date to the list's date, with
 * the stock's bar, or null when it has none or no trades that day.
 */
export function tradeSessions(
  t: Trade,
  market: MarketInfo,
  prices: PriceRow | undefined,
): (RuleBar | null)[] {
  const bars = new Map<string, RuleBar>()
  prices?.sessions.forEach((date, i) => {
    const bar = prices.bars[i]
    if (!bar) return
    const [open, high, low, close, volume] = bar
    if (volume > 0) bars.set(date, { date, open, high, low, close, volume })
  })
  return market.sessions
    .filter((d) => d >= t.plan.entryDate && d <= market.signalDate)
    .map((d) => bars.get(d) ?? null)
}

/** The close of the session before `date`, from the prices. */
function closeBefore(prices: PriceRow, date: string): number | null {
  let close: number | null = null
  prices.sessions.forEach((d, i) => {
    const bar = prices.bars[i]
    if (d < date && bar && bar[4] > 0) close = bar[3]
  })
  return close
}

/** A dividend above 2% after the standing order was set: the broker cancelled it. */
function dividendSince(
  t: Trade,
  market: MarketInfo,
  prices: PriceRow | undefined,
): boolean {
  if (!prices || t.exitsSetAt === null) return false
  const setAt = t.exitsSetAt
  return prices.dividends.some((d) => {
    if (d.date < t.plan.entryDate || d.date > market.signalDate) return false
    const before = closeBefore(prices, d.date)
    return (
      before !== null &&
      d.amount / before > DIVIDEND_SHARE &&
      setAt < sessionTimes(d.date).closes
    )
  })
}

function earningsText(
  market: MarketInfo,
  resultsOn: string | undefined,
): string | null {
  if (resultsOn === undefined) return null
  const until =
    sessionAfter(market.sessions, market.signalDate, RESULTS_AHEAD) ??
    market.sessions.at(-1)
  if (resultsOn < market.signalDate || until === undefined || resultsOn > until)
    return null
  return `Results on ${formatDay(resultsOn)}. Decide: sell before the report, or accept a jump past your stop.`
}

/** What to do with the trade today. The first rule that applies wins. */
export function adviceFor(
  t: Trade,
  market: MarketInfo,
  prices: PriceRow | undefined,
  now: number,
  resultsOn?: string,
): Advice {
  const sessions = tradeSessions(t, market, prices)
  const day = sessions.length
  const { plan } = t
  const advice = (
    kind: AdviceKind,
    text: string,
    more: Partial<Omit<Advice, 'kind' | 'text'>> = {},
  ): Advice => ({
    kind,
    text,
    ifNo: null,
    asks: null,
    day,
    since: null,
    price: null,
    earnings: null,
    ...more,
  })
  const lastDay = `${formatDay(plan.lastExitDate)} was the last day. Did you sell?`
  const afterLastDay = {
    ifNo: 'Sell at the next opening, and cancel your standing order.',
    asks: 'sold' as const,
  }

  if (t.status === 'closed')
    return advice(
      'closed',
      t.exitDate ? `Sold on ${formatDay(t.exitDate)}.` : 'Sold.',
    )
  if (t.status === 'not_filled')
    return advice('not_filled', 'Not bought. Do not chase it.')

  // 1. A company action broke the prices.
  if (prices?.breaks.some((date) => date >= plan.entryDate))
    return advice(
      'paused',
      'Check the new prices at your broker before doing anything.',
    )

  // 2. Not bought yet, or not answered.
  if (t.status === 'ordered') {
    if (now < sessionTimes(plan.entryDate).closes)
      return advice(
        'place_order',
        `Buy at ${price(plan.limit)} or less, delivery, next session only.`,
      )
    const rule = follow(plan, sessions)
    if (rule.status === 'not_filled')
      return advice('not_filled', 'Not bought. Do not chase it.')
    return advice('ask_bought', `Did you buy ${t.name}?`, {
      asks: 'bought',
      since: rule.fill === null ? null : plan.entryDate,
      price: rule.fill,
    })
  }

  // 3. The rule has closed the trade: the first exit counts.
  const rule = follow(plan, sessions, t.fill ?? undefined)
  const found = { since: rule.exitDate, price: rule.exit }
  if (rule.status === 'closed') {
    if (rule.reason === 'stop')
      return advice(
        'exit_stop',
        'The price reached your stop. Did your broker sell?',
        {
          ifNo: 'Place a sell order for the next opening now.',
          asks: 'sold',
          ...found,
        },
      )
    if (rule.reason === 'target')
      return advice(
        'exit_target',
        'The price reached your target. Did your broker sell?',
        { ifNo: 'Sell at the next opening.', asks: 'sold', ...found },
      )
    return advice('exit_time', lastDay, { ...afterLastDay, ...found })
  }

  // 4. Locked at the daily price limit, from session 3.
  const last = sessions.at(-1)
  if (last && day >= FIRST_SALE && isLocked(last)) {
    const here = { since: last.date, price: last.close }
    if (last.close <= plan.stop)
      return advice(
        'exit_locked',
        'There may be no buyers today. Place the sell order again for the next session, and expect a lower price.',
        here,
      )
    if (last.close >= plan.target)
      return advice(
        'exit_target',
        'The price reached your target. Did your broker sell?',
        { ifNo: 'Sell at the next opening.', asks: 'sold', ...here },
      )
  }

  // 5. The last day.
  if (day >= plan.hold) return advice('exit_time', lastDay, afterLastDay)
  if (day === plan.hold - 1) {
    const next =
      sessionAfter(market.sessions, market.signalDate, 1) ?? plan.lastExitDate
    return advice(
      'exit_time',
      `Sell in the next session, before ${stockholmTime(sessionTimes(next).closes)}, and cancel your standing order.`,
    )
  }

  // 6. The standing sell order: after session 2, and again after a dividend.
  if (day >= 2 && (t.exitsSetAt === null || dividendSince(t, market, prices)))
    return advice(
      'set_exits',
      `Set your standing sell order now: stop ${price(plan.stop)}, target ${price(plan.target)}, ${t.shares} shares.`,
      { asks: 'exits_set' },
    )

  // 7. Nothing to do.
  if (day < FIRST_SALE) {
    const starts =
      sessionAfter(market.sessions, plan.entryDate, FIRST_SALE - 1) ??
      plan.entryDate
    return advice(
      'no_exit_yet',
      `You cannot sell yet. The stop starts on ${formatDay(starts)}.`,
    )
  }
  return advice('hold', `Hold, day ${day} of ${plan.hold}.`, {
    earnings: earningsText(market, resultsOn),
  })
}

/**
 * Works splits and bonus issues after the signal into the trade, once each:
 * prices, `fill` and ATR divided by the ratio, shares multiplied and rounded
 * down, stop and target to the nearest tick and the limit down. The standing
 * order is gone, so it asks for new exits. `tick` is the row's in today's
 * list, or `plan.tick` when the stock has left it.
 */
export function applySplits(t: Trade, prices: PriceRow, tick: number): Trade {
  if (t.status !== 'ordered' && t.status !== 'open') return t
  const pending = prices.splits
    .filter(
      (s) => s.date > t.plan.signalDate && !t.splitsApplied.includes(s.date),
    )
    .sort((a, b) => a.date.localeCompare(b.date))
  if (pending.length === 0) return t
  const ratio = pending.reduce((product, s) => product * s.ratio, 1)
  const { plan } = t
  return {
    ...t,
    shares: Math.floor(t.shares * ratio + 1e-9),
    fill: t.fill === null ? null : t.fill / ratio,
    exitsSetAt: null,
    splitsApplied: [...t.splitsApplied, ...pending.map((s) => s.date)],
    plan: {
      ...plan,
      limit: roundToTick(plan.limit / ratio, tick, 'down'),
      stop: roundToTick(plan.stop / ratio, tick, 'nearest'),
      target: roundToTick(plan.target / ratio, tick, 'nearest'),
      atr: plan.atr / ratio,
      tick,
    },
  }
}

/** An unanswered question first, then the standing order, then the rest. */
function urgency(advice: Advice): number {
  if (advice.asks === 'bought' || advice.asks === 'sold') return 0
  if (advice.asks === 'exits_set') return 1
  return 2
}

/** The order of Trades: questions, then the standing order, then the nearest last day. */
export function compareTrades(
  a: { trade: Trade; advice: Advice },
  b: { trade: Trade; advice: Advice },
): number {
  return (
    urgency(a.advice) - urgency(b.advice) ||
    a.trade.plan.lastExitDate.localeCompare(b.trade.plan.lastExitDate)
  )
}
