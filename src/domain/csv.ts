// Trades as a CSV file for a spreadsheet: commas, a decimal point, CRLF line
// ends and a UTF-8 byte order mark, so Excel reads the ₹ and the names.
import { tradeResult } from './tradeResult.ts'
import type { Trade } from './types.ts'

const COLUMNS = [
  'kind',
  'status',
  'symbol',
  'name',
  'signal_date',
  'entry_date',
  'hold_sessions',
  'shares',
  'limit',
  'stop',
  'target',
  'bought_at',
  'bought_on',
  'sold_at',
  'sold_on',
  'reason',
  'costs_inr',
  'profit_inr',
  'result_r',
  'sek_per_inr_bought',
  'sek_per_inr_sold',
  'profit_sek',
  'notes',
] as const

type Cell = string | number | null

/**
 * Text that starts like a formula gets a ' in front, so a spreadsheet shows
 * it instead of running it. A field with a comma, quote or line break is quoted.
 */
function text(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

function round(value: number, decimals: number): number {
  const rounded = Number(value.toFixed(decimals))
  return Object.is(rounded, -0) ? 0 : rounded
}

const cell = (value: Cell) =>
  value === null ? '' : typeof value === 'number' ? String(value) : value

function row(t: Trade): Cell[] {
  const { plan } = t
  // The result columns stay empty until a trade is closed.
  const fx = t.fxAtSell ?? t.fxAtBuy
  const result =
    t.status === 'closed' && t.exit !== null && fx !== null
      ? tradeResult(t, t.exit, fx)
      : null
  return [
    t.kind,
    t.status,
    text(t.symbol),
    text(t.name),
    plan.signalDate,
    plan.entryDate,
    plan.hold,
    t.shares,
    plan.limit,
    plan.stop,
    plan.target,
    t.fill,
    t.fillDate,
    t.exit,
    t.exitDate,
    t.exitReason,
    result && round(result.costs, 2),
    result && round(result.profit, 2),
    result && round(result.r, 4),
    t.fxAtBuy,
    t.fxAtSell,
    result && round(result.profitSek, 2),
    t.notes === '' ? null : text(t.notes),
  ]
}

export function tradesCsv(trades: readonly Trade[]): string {
  const lines = [
    COLUMNS.join(','),
    ...trades.map((t) => row(t).map(cell).join(',')),
  ]
  return `\uFEFF${lines.map((line) => `${line}\r\n`).join('')}`
}
