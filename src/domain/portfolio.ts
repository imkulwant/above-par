// What the trades and holdings of one kind are worth in kronor, and how much
// cash is left for new trades. The sums are those of Task 6.7 in
// docs/plans/phase-6.md, for quantity q, price paid a, price now x, costs k in
// the currency of the position, and kronor per unit when bought f0 and now f1:
//   value = q × x × f1,  fromRate = q × a × (f1 − f0),
//   profit = value − q × a × f0 − k × f1,
//   lossAtStop = (q × (a − stop) + k) × f1, for open trades only.
import { tradeCosts } from './costs.ts'
import { tradeResult } from './tradeResult.ts'
import type { Holding, SettingValues, Trade } from './types.ts'

export interface Position {
  id: string
  source: 'trade' | 'holding'
  symbol: string | null
  name: string
  sector: string
  currency: string
  valueSek: number
  profitSek: number
  fromRateSek: number
  /** The day of the price used. */
  priceDate: string
  /** null without a stop: a holding. */
  lossAtStopSek: number | null
}

export interface Portfolio {
  positions: Position[]
  valueSek: number
  valueInr: number
  profitSek: number
  fromRateSek: number
  bySector: { name: string; share: number }[]
  byCurrency: { name: string; share: number }[]
  /** What is lost if every stop is reached, compared with the prices paid. */
  riskSek: number
  /** Names of the holdings, which have no stop, also those without a rate. */
  withoutStop: string[]
  /** Names of the positions left out for want of a rate. */
  missingRate: string[]
}

export interface PortfolioInput {
  trades: Trade[]
  holdings: Holding[]
  /** Today's close and its day, by NSE symbol. */
  closes: Record<string, { price: number; date: string }>
  /** The industry of each NSE symbol, used as the sector of a trade. */
  industries: Record<string, string>
  /** Rupees for one krona today. */
  perSek: number
  rates: SettingValues['rates']
}

const NO_SECTOR = 'Other'

/** Kronor for one unit now, or null when Kul has not typed a rate. */
function rateNow(
  currency: string,
  perSek: number,
  rates: SettingValues['rates'],
): number | null {
  if (currency === 'INR') return 1 / perSek
  if (currency === 'SEK') return 1
  return rates[currency]?.sek ?? null
}

function tradePosition(t: Trade, input: PortfolioInput): Position | null {
  if (t.fill === null) return null
  const f1 = 1 / input.perSek
  const close = input.closes[t.symbol]
  // A stock that left the list keeps the price it was bought at.
  const x = close?.price ?? t.fill
  const now = tradeResult(t, x, f1)
  const atStop = tradeResult(t, t.plan.stop, f1)
  return {
    id: t.id,
    source: 'trade',
    symbol: t.symbol,
    name: t.name,
    sector: input.industries[t.symbol] ?? NO_SECTOR,
    currency: 'INR',
    valueSek: t.shares * x * f1,
    profitSek: now.profitSek,
    fromRateSek: now.fromRate,
    priceDate: close?.date ?? t.fillDate ?? t.plan.entryDate,
    lossAtStopSek: (t.shares * (t.fill - t.plan.stop) + atStop.costs) * f1,
  }
}

function holdingPosition(h: Holding, f1: number, input: PortfolioInput) {
  // Only an Indian stock has a close in the list.
  const close =
    h.symbol !== null && h.currency === 'INR'
      ? input.closes[h.symbol]
      : undefined
  // Without a typed price, the price paid stands in.
  const x = close?.price ?? h.typedPrice ?? h.averagePrice
  const value = h.quantity * x * f1
  const paid = h.quantity * h.averagePrice
  return {
    id: h.id,
    source: 'holding' as const,
    symbol: h.symbol,
    name: h.name,
    sector: h.sector || NO_SECTOR,
    currency: h.currency,
    valueSek: value,
    profitSek: value - paid * h.fxAtBuy,
    fromRateSek: paid * (f1 - h.fxAtBuy),
    priceDate: close?.date ?? h.typedPriceDate ?? h.buyDate,
    lossAtStopSek: null,
  }
}

/** Each group's share of the value, the largest first. */
function shares(
  positions: Position[],
  group: (p: Position) => string,
  total: number,
): { name: string; share: number }[] {
  const sums = new Map<string, number>()
  for (const p of positions)
    sums.set(group(p), (sums.get(group(p)) ?? 0) + p.valueSek)
  return [...sums]
    .map(([name, value]) => ({ name, share: total > 0 ? value / total : 0 }))
    .sort((a, b) => b.share - a.share || a.name.localeCompare(b.name))
}

/** Open trades of `kind`, and for real money the holdings too. */
export function portfolio(
  kind: Trade['kind'],
  input: PortfolioInput,
): Portfolio {
  const positions: Position[] = []
  const missingRate: string[] = []
  const withoutStop: string[] = []
  for (const t of input.trades) {
    if (t.kind !== kind || t.status !== 'open') continue
    const p = tradePosition(t, input)
    if (p) positions.push(p)
  }
  if (kind === 'real')
    for (const h of input.holdings) {
      withoutStop.push(h.name)
      const f1 = rateNow(h.currency, input.perSek, input.rates)
      if (f1 === null) missingRate.push(h.name)
      else positions.push(holdingPosition(h, f1, input))
    }
  const sum = (pick: (p: Position) => number) =>
    positions.reduce((total, p) => total + pick(p), 0)
  const valueSek = sum((p) => p.valueSek)
  return {
    positions,
    valueSek,
    valueInr: valueSek * input.perSek,
    profitSek: sum((p) => p.profitSek),
    fromRateSek: sum((p) => p.fromRateSek),
    bySector: shares(positions, (p) => p.sector, valueSek),
    byCurrency: shares(positions, (p) => p.currency, valueSek),
    riskSek: sum((p) => p.lossAtStopSek ?? 0),
    withoutStop,
    missingRate,
  }
}

/**
 * The account less what the ordered and open trades of `kind` took: shares
 * at the price paid, or the limit while ordered, plus the cost to buy. Never
 * below 0. `perSek`, today's rupees for one krona, prices a fee charged in
 * kronor on a trade not yet bought; without it such a fee counts as 0.
 */
export function freeCash(
  kind: Trade['kind'],
  trades: Trade[],
  accountInr: number,
  perSek?: number,
): number {
  let used = 0
  for (const t of trades) {
    if (t.kind !== kind || (t.status !== 'ordered' && t.status !== 'open'))
      continue
    const price = t.fill ?? t.plan.limit
    const rate = t.fxAtBuy ? 1 / t.fxAtBuy : perSek
    // Without a rate, the part of a fee charged in kronor cannot be priced.
    const costs =
      rate === undefined && t.costs.feeCurrency === 'SEK'
        ? { ...t.costs, feeFixed: 0, feePerShare: 0, feeMin: 0, feeMax: 0 }
        : t.costs
    const { buy } = tradeCosts(costs, {
      shares: t.shares,
      buyPrice: price,
      sellPrice: price,
      hold: t.plan.hold,
      perSek: rate ?? 1,
    })
    used += t.shares * price + buy
  }
  return Math.max(0, accountInr - used)
}
