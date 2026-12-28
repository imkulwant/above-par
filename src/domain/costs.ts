// Trading costs, with the formulas of the spec's "Costs" section.
// Percentages are as typed (0.1187 means 0.1187%). Amounts are in the trade's
// own currency, except the commission amounts when feeCurrency is 'SEK'.
import type { Hold } from './contract.ts'
import { NUMBER_ERRORS, parseNumber } from './numbers.ts'

export interface CostSettings {
  feePct: number
  feeFixed: number
  feePerShare: number
  feeMin: number
  feeMax: number
  feeTaxPct: number
  buyPct: number
  sellPct: number
  sellFixed: number
  fxPct: number
  spreadPct: number
  holdPct: number
  feeCurrency: 'trade' | 'SEK'
}

export type CostKey = Exclude<keyof CostSettings, 'feeCurrency'>

/** India's standard charges for shares held overnight, from Zerodha's charges page. */
export const INDIA_STANDARD = {
  buyPct: 0.1187,
  sellPct: 0.1037,
  sellFixed: 15.34,
  feeTaxPct: 18,
  checkedOn: '2026-12-26',
} as const

export const COST_FIELDS: readonly {
  key: CostKey
  label: string
  hint?: string
  max: number | null
}[] = [
  { key: 'feePct', label: 'Commission, % of the amount', max: 10 },
  { key: 'feeFixed', label: 'Fixed commission per order', max: null },
  { key: 'feePerShare', label: 'Commission per share', max: null },
  { key: 'feeMin', label: 'Lowest commission per order', max: null },
  {
    key: 'feeMax',
    label: 'Highest commission per order',
    hint: '0 means no upper limit.',
    max: null,
  },
  {
    key: 'feeTaxPct',
    label: 'Tax on the commission, %',
    hint: 'GST in India.',
    max: 30,
  },
  {
    key: 'buyPct',
    label: 'Taxes and charges when buying, % of the amount',
    max: 10,
  },
  {
    key: 'sellPct',
    label: 'Taxes and charges when selling, % of the amount',
    max: 10,
  },
  {
    key: 'sellFixed',
    label: 'Fixed charge per sale',
    hint: 'The DP charge in India.',
    max: null,
  },
  {
    key: 'fxPct',
    label: 'Currency exchange, % each way',
    hint: '0 if the money stays in rupees between trades.',
    max: 10,
  },
  {
    key: 'spreadPct',
    label: 'Spread, % each way',
    hint: 'The gap between the price you see and the price you get.',
    max: 10,
  },
  { key: 'holdPct', label: 'Custody fee, % per year', max: 10 },
]

const DECIMALS = 4
const EMPTY = 'Enter a number. Use 0 if your broker does not charge this.'
const MAX_BELOW_MIN = 'The highest commission cannot be below the lowest.'

function commission(
  c: CostSettings,
  amount: number,
  shares: number,
  perSek: number,
) {
  const rate = c.feeCurrency === 'SEK' ? perSek : 1
  let fee =
    (c.feePct / 100) * amount + (c.feeFixed + c.feePerShare * shares) * rate
  fee = Math.max(fee, c.feeMin * rate)
  if (c.feeMax > 0) fee = Math.min(fee, c.feeMax * rate)
  return fee * (1 + c.feeTaxPct / 100)
}

function side(c: CostSettings, amount: number, shares: number, perSek: number) {
  return (
    commission(c, amount, shares, perSek) +
    ((c.fxPct + c.spreadPct) / 100) * amount
  )
}

export function tradeCosts(
  c: CostSettings,
  t: {
    shares: number
    buyPrice: number
    sellPrice: number
    hold: Hold
    perSek: number
  },
): { buy: number; sell: number; custody: number; total: number } {
  const bought = t.shares * t.buyPrice
  const sold = t.shares * t.sellPrice
  const buy = side(c, bought, t.shares, t.perSek) + (c.buyPct / 100) * bought
  const sell =
    side(c, sold, t.shares, t.perSek) + (c.sellPct / 100) * sold + c.sellFixed
  // The full holding time, to be cautious.
  const custody = ((c.holdPct / 100) * bought * ((t.hold * 7) / 5)) / 365
  return { buy, sell, custody, total: buy + sell + custody }
}

/** The costs of a round trip at the buying price, in units of 2 × ATR per share. */
export function costR(
  c: CostSettings,
  t: {
    shares: number
    buyPrice: number
    atr: number
    hold: Hold
    perSek: number
  },
): number {
  const { total } = tradeCosts(c, { ...t, sellPrice: t.buyPrice })
  return total / (t.shares * 2 * t.atr)
}

/** The lowest price on the tick at which a sale earns back every cost. */
export function breakEven(
  c: CostSettings,
  t: {
    shares: number
    buyPrice: number
    tick: number
    hold: Hold
    perSek: number
  },
): number {
  const gain = (price: number) =>
    t.shares * (price - t.buyPrice) -
    tradeCosts(c, { ...t, sellPrice: price }).total
  let low = t.buyPrice
  let high = 3 * t.buyPrice
  if (gain(low) < 0) {
    for (let i = 0; i < 100; i++) {
      const middle = (low + high) / 2
      if (gain(middle) >= 0) high = middle
      else low = middle
    }
    low = high
  }
  const steps = Math.ceil(Math.round((low / t.tick) * 1e9) / 1e9)
  return Math.round(steps * t.tick * 1e9) / 1e9
}

export type CostDraft = Record<CostKey, string> & {
  feeCurrency: 'trade' | 'SEK'
}

/** The form's text for saved costs. */
export function costDraftOf(c: CostSettings): CostDraft {
  const draft = { feeCurrency: c.feeCurrency } as CostDraft
  for (const field of COST_FIELDS) draft[field.key] = String(c[field.key])
  return draft
}

export function readCostDraft(
  draft: CostDraft,
):
  | { ok: true; costs: CostSettings }
  | { ok: false; errors: Partial<Record<CostKey, string>> } {
  const errors: Partial<Record<CostKey, string>> = {}
  const costs = { feeCurrency: draft.feeCurrency } as CostSettings
  for (const field of COST_FIELDS) {
    const parsed = parseNumber(draft[field.key], DECIMALS)
    if (!parsed.ok) {
      errors[field.key] =
        parsed.reason === 'empty' ? EMPTY : NUMBER_ERRORS[parsed.reason]
    } else if (field.max !== null && parsed.value > field.max) {
      errors[field.key] = `Enter at most ${field.max}.`
    } else {
      costs[field.key] = parsed.value
    }
  }
  if (
    errors.feeMin === undefined &&
    errors.feeMax === undefined &&
    costs.feeMax > 0 &&
    costs.feeMax < costs.feeMin
  ) {
    errors.feeMax = MAX_BELOW_MIN
  }
  return Object.keys(errors).length > 0
    ? { ok: false, errors }
    : { ok: true, costs }
}
