// The data files the engine publishes, as the app reads them. Field names are
// those of docs/PLAN.md, "Data files (contract)". Every file is checked here
// after it is decrypted and before anything uses it.
import { z } from 'zod'
import { isLocalDate } from './dates.ts'

// The Content-Security-Policy forbids generated code, which Zod otherwise uses
// to speed up parsing.
z.config({ jitless: true })

// `z.object` ignores fields it does not know, so data from a newer engine
// never breaks an older installed app. scripts/check-data.ts reports them.

export const HOLDS = [5, 10, 20, 40, 60] as const
export type Hold = (typeof HOLDS)[number]

/** A chance, a share or a percentile may be off by this much in total. */
const SUM_TOLERANCE = 0.001

const date = z.string().refine(isLocalDate, 'Not a date (YYYY-MM-DD)')
const time = z.iso.datetime({ offset: true })
const price = z.number().positive().finite()
const share = z.number().min(0).max(1)
const symbol = z.string().min(1).max(30)
const text = z.string().max(500)
const exchange = z.literal('NSE')
const currency = z.literal('INR')
const hold = z.union(HOLDS.map((h) => z.literal(h)))

const byHold = <T extends z.ZodType>(value: T) =>
  z.object({ 5: value, 10: value, 20: value, 40: value, 60: value })

const OddsSchema = z
  .object({
    target: share,
    stop: share,
    time: share,
    /** How trades that end on the last day turn out, in R: the 0th to the 100th percentile. */
    timeQ: z.array(z.number().finite()).length(11),
    avgR: z.number().finite(),
    se: z.number().min(0).finite(),
  })
  .refine(
    (o) => Math.abs(o.target + o.stop + o.time - 1) <= SUM_TOLERANCE,
    'The chances of target, stop and time must add up to 1',
  )
  .refine(
    (o) => o.timeQ.every((q, i) => i === 0 || q >= o.timeQ[i - 1]!),
    'The points of timeQ must never fall',
  )

const OddsByHoldSchema = byHold(OddsSchema)

const MarketSchema = z.object({
  signalDate: date,
  entryDate: date,
  lastExitDate: byHold(date),
  /** The last 250 and the next 65 sessions. */
  sessions: z.array(date),
  /** From here the holidays are not official yet. */
  provisionalFrom: date.optional(),
  method: z.enum(['A', 'B', 'C']),
  beatsPar: z.boolean(),
  par: OddsByHoldSchema,
  /** Rupees for one krona. */
  perSek: price,
  indexClose: price,
  indexAbove200d: z.boolean(),
  shareAbove200d: share,
})

const NewsSchema = z.object({
  title: text,
  url: z.url({ protocol: /^https?$/ }),
  source: text,
  publishedAt: time,
})

const LatestRowSchema = z.object({
  symbol,
  name: text,
  kind: z.literal('stock'),
  exchange,
  currency,
  industry: text,
  /** Set when today's price was missing. */
  oldSignalDate: date.optional(),
  close: price,
  atr: price,
  tick: price,
  limit: price,
  stop: price,
  target: price,
  setups: z.array(z.string().max(50)),
  /** The daily price limit, absent when there is no fixed one. */
  bandPct: z.number().positive().max(100).optional(),
  odds: OddsByHoldSchema,
  prevOdds: OddsByHoldSchema.optional(),
  /** An announced date, never an estimate. */
  resultsOn: date.optional(),
  news: z.array(NewsSchema).optional(),
})

export const LatestSchema = z.object({
  markets: z.object({ NSE: MarketSchema }),
  scanned: z.number().int().nonnegative(),
  failed: z.array(
    z.object({
      symbol,
      reason: z.enum(['no_price', 'price_break', 'mismatch', 'too_new']),
    }),
  ),
  checkedWithExchange: z.boolean(),
  /** False when the results calendar could not be read. */
  resultsChecked: z.boolean(),
  rows: z.array(LatestRowSchema),
})

const volume = z.number().int().nonnegative()
const barPrice = z.number().nonnegative().finite()

const PriceRowSchema = z
  .object({
    symbol,
    exchange,
    /** Up to 250 sessions, one for each bar. */
    sessions: z.array(date).max(250),
    /** `[open, high, low, close, volume]`. */
    bars: z.array(z.tuple([barPrice, barPrice, barPrice, barPrice, volume])),
    splits: z.array(z.object({ date, ratio: z.number().positive() })),
    dividends: z.array(z.object({ date, amount: z.number().positive() })),
    breaks: z.array(date),
    /** The day it left the index. */
    leftOn: date.optional(),
  })
  .refine(
    (row) => row.bars.length === row.sessions.length,
    'Every session needs exactly one bar',
  )

export const PricesSchema = z.object({ rows: z.array(PriceRowSchema) })

export const FIGURE_KEYS = [
  'marketValue',
  'shares',
  'revenue',
  'netIncome',
  'eps',
  'freeCashFlow',
  'revenueGrowth1y',
  'revenueGrowth3y',
  'netIncomeGrowth1y',
  'netIncomeGrowth3y',
  'equityGrowth1y',
  'grossMargin',
  'operatingMargin',
  'netMargin',
  'returnOnEquity',
  'returnOnAssets',
  'debt',
  'equity',
  'debtToEquity',
  'cashFlowToDebt',
  'equityToAssets',
  'priceToEarnings',
  'priceToSales',
  'priceToFreeCashFlow',
  'priceToBook',
] as const

const FigureSchema = z.union([
  z.object({
    value: z.number().finite(),
    periodEnd: date,
    period: z.enum(['fourQuarters', 'year', 'date']),
  }),
  z.object({ missing: z.enum(['notAvailable', 'noProfit', 'negativeEquity']) }),
])

const GradeSchema = z.enum(['A', 'B', 'C', 'D', 'E'])

const CompanyRowSchema = z.object({
  symbol,
  exchange,
  group: text,
  kind: z.enum(['company', 'lender', 'insurer']),
  /** Amounts are always in rupees; this says whether they were converted. */
  reportedIn: z.enum(['INR', 'USD']),
  figures: z.object(
    Object.fromEntries(FIGURE_KEYS.map((key) => [key, FigureSchema])) as Record<
      FigureKey,
      typeof FigureSchema
    >,
  ),
  grades: z.object({
    price: GradeSchema.optional(),
    growth: GradeSchema.optional(),
    profitability: GradeSchema.optional(),
    health: GradeSchema.optional(),
    overall: GradeSchema.optional(),
  }),
})

export const CompaniesSchema = z.object({
  asOf: date,
  rows: z.array(CompanyRowSchema),
})

const RecordPlanSchema = z
  .object({
    id: z.string().max(80),
    symbol,
    exchange,
    signalDate: date,
    entryDate: date,
    hold,
    rank: z.number().int().positive(),
    limit: price,
    stop: price,
    target: price,
    /** After a fixed cost of 0.15% per side. */
    profit: share,
    par: share,
    status: z.enum([
      'waiting',
      'open',
      'not_filled',
      'paused',
      'void',
      'closed',
    ]),
    fill: price.optional(),
    exit: price.optional(),
    exitDate: date.optional(),
    exitReason: z.enum(['target', 'stop', 'time']).optional(),
    /** Before costs. */
    r: z.number().finite().optional(),
    session: z.number().int().nonnegative().optional(),
  })
  .refine(
    (p) => p.id === `${p.entryDate}-${p.symbol}-${p.hold}`,
    'A plan id is <entryDate>-<symbol>-<hold>',
  )

export const RecordSchema = z.object({
  plans: z.array(RecordPlanSchema),
  days: z.array(
    z.object({
      signalDate: date,
      exchange,
      hold,
      averageR: z.number().finite(),
      profitRate: share,
    }),
  ),
})

/** The file of Phase 1 that measures the sources. Phase 4 removes it. */
export const ProbeSchema = z.object({
  signalDate: date,
  rows: z.array(z.object({ symbol, close: price, nseClose: price.nullable() })),
  sources: z.array(
    z.object({
      name: z.string().max(50),
      ok: z.boolean(),
      /** 0 means no answer. */
      status: z.number().int().nonnegative(),
      seconds: z.number().nonnegative(),
    }),
  ),
})

export type DataFileName =
  'latest' | 'prices' | 'companies' | 'probe' | `record-${string}`

const RECORD_NAME = /^record-\d{4}-(0[1-9]|1[0-2])$/
const FIXED_NAMES = ['latest', 'prices', 'companies', 'probe'] as const

export function isDataFileName(name: string): name is DataFileName {
  return (
    (FIXED_NAMES as readonly string[]).includes(name) || RECORD_NAME.test(name)
  )
}

/** 16 bytes in base64. */
const SALT = /^[A-Za-z0-9+/]{21}[AQgw]==$/
const PATH = /^([a-z0-9-]+)\.[0-9a-f]{16}\.bin$/

export const ManifestSchema = z.object({
  schemaVersion: z.literal(1),
  generatedAt: time,
  salt: z.string().regex(SALT, 'The salt must be 16 bytes in base64'),
  iterations: z.number().int().positive(),
  files: z
    .record(z.string(), z.string().regex(PATH))
    .refine(
      (files) =>
        Object.entries(files).every(
          ([name, path]) =>
            isDataFileName(name) && PATH.exec(path)?.[1] === name,
        ),
      'Each file must be a known name with its own hashed path',
    ),
})

/** The schema of a readable data file, or null for a name the app does not know. */
export function schemaFor(name: string): z.ZodType | null {
  switch (name) {
    case 'latest':
      return LatestSchema
    case 'prices':
      return PricesSchema
    case 'companies':
      return CompaniesSchema
    case 'probe':
      return ProbeSchema
    default:
      return RECORD_NAME.test(name) ? RecordSchema : null
  }
}

export type Odds = z.infer<typeof OddsSchema>
export type OddsByHold = z.infer<typeof OddsByHoldSchema>
export type MarketInfo = z.infer<typeof MarketSchema>
export type Latest = z.infer<typeof LatestSchema>
export type LatestRow = z.infer<typeof LatestRowSchema>
export type Prices = z.infer<typeof PricesSchema>
export type PriceRow = z.infer<typeof PriceRowSchema>
export type FigureKey = (typeof FIGURE_KEYS)[number]
export type Figure = z.infer<typeof FigureSchema>
export type Grade = z.infer<typeof GradeSchema>
export type Companies = z.infer<typeof CompaniesSchema>
export type CompanyRow = z.infer<typeof CompanyRowSchema>
export type RecordMonth = z.infer<typeof RecordSchema>
export type RecordPlan = z.infer<typeof RecordPlanSchema>
export type Manifest = z.infer<typeof ManifestSchema>
export type Probe = z.infer<typeof ProbeSchema>
