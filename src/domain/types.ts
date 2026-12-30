// Types shared by every layer.
import { z } from 'zod'
import { HOLDS, type Hold } from './contract.ts'
import type { CostSettings } from './costs.ts'
import { isLocalDate } from './dates.ts'

// The Content-Security-Policy forbids generated code, which Zod otherwise uses
// to speed up parsing.
z.config({ jitless: true })

export type Id = string
/** Milliseconds since 1970, as Date.now() gives them. */
export type EpochMs = number
/** A calendar date, YYYY-MM-DD. */
export type LocalDate = string

/** One row of the settings table. */
export interface Setting {
  key: string
  value: unknown
  updatedAt: EpochMs
}

/**
 * The key that opens the data files, kept in IndexedDB and never in a backup.
 * `salt` and `iterations` are those of the manifest it was made for: when the
 * published ones differ, the passphrase was changed.
 */
export interface DataKey {
  id: 'data'
  key: CryptoKey
  salt: string
  iterations: number
}

/** The values of the settings table, by key. */
export interface SettingValues {
  /** Costs for each exchange; null until first use is complete. */
  costs: { NSE: CostSettings } | null
  account: { amount: number; currency: 'INR' | 'SEK' } | null
  /** Largest loss per trade and largest position, as % of the account. */
  limits: { maxLossPct: number; maxPositionPct: number; maxOpenTrades: number }
  hold: Hold
  /** Set once the welcome screen has been completed. */
  onboarded: boolean
  /** When a JSON backup last reached Kul. */
  lastBackupAt: EpochMs | null
  /** Kronor for one unit, typed by Kul, for currencies other than INR and SEK. */
  rates: Record<string, { sek: number; date: LocalDate }>
}

/** One watched stock. */
export interface WatchItem {
  symbol: string
  updatedAt: EpochMs
}

const amount = z.number().finite().nonnegative()
const percent = (max: number) => amount.max(max)
const price = z.number().finite().positive()
const date = z.string().refine(isLocalDate, 'Not a date (YYYY-MM-DD)')
const epochMs = z.number().int().nonnegative().max(8.64e15)

/** The cost settings as stored, with the limits of the cost form. */
export const CostSettingsSchema: z.ZodType<CostSettings> = z.strictObject({
  feePct: percent(10),
  feeFixed: amount,
  feePerShare: amount,
  feeMin: amount,
  feeMax: amount,
  feeTaxPct: percent(30),
  buyPct: percent(10),
  sellPct: percent(10),
  sellFixed: amount,
  fxPct: percent(10),
  spreadPct: percent(10),
  holdPct: percent(10),
  feeCurrency: z.enum(['trade', 'SEK']),
})

/**
 * A trade Kul recorded, paper or real. It keeps a copy of the plan and the
 * costs of the day it was recorded, so a later list or setting never changes
 * it. The same plan recorded twice is two trades: nothing looks one up by
 * `planId`.
 */
export const TradeSchema = z
  .strictObject({
    id: z.string().min(1).max(100),
    planId: z.string().min(1).max(100),
    kind: z.enum(['paper', 'real']),
    symbol: z.string().min(1).max(30),
    name: z.string().max(500),
    status: z.enum(['ordered', 'open', 'closed', 'not_filled']),
    plan: z.strictObject({
      limit: price,
      stop: price,
      target: price,
      atr: price,
      hold: z.union(HOLDS.map((h) => z.literal(h))),
      tick: price,
      signalDate: date,
      entryDate: date,
      lastExitDate: date,
    }),
    shares: z.number().int().positive(),
    fill: price.nullable(),
    fillDate: date.nullable(),
    exit: price.nullable(),
    exitDate: date.nullable(),
    exitReason: z.enum(['target', 'stop', 'time', 'other']).nullable(),
    costs: CostSettingsSchema,
    /** All charges for buying and selling, when Kul knows them. */
    realCosts: amount.nullable(),
    /** Kronor for one rupee on the day of buying and of selling. */
    fxAtBuy: price.nullable(),
    fxAtSell: price.nullable(),
    /** When Kul said the standing sell order was set. */
    exitsSetAt: epochMs.nullable(),
    notes: z.string().max(5000),
    /** Dates of splits already worked into the shares and prices. */
    splitsApplied: z.array(date),
    createdAt: epochMs,
    updatedAt: epochMs,
  })
  .superRefine((t, ctx) => {
    const need = (ok: boolean, message: string) => {
      if (!ok) ctx.addIssue({ code: 'custom', message })
    }
    if (t.status === 'open' || t.status === 'closed')
      need(
        t.fill !== null && t.fillDate !== null,
        'A bought trade needs its price and date.',
      )
    if (t.status === 'closed')
      need(
        t.exit !== null && t.exitDate !== null && t.exitReason !== null,
        'A sold trade needs its price, date and reason.',
      )
  })

export type Trade = z.infer<typeof TradeSchema>
export type NewTrade = Omit<Trade, 'id' | 'createdAt' | 'updatedAt'>

/**
 * Something Kul owns outside the trades: a stock, a fund or cash in another
 * currency. Holdings are always real money.
 */
export const HoldingSchema = z.strictObject({
  id: z.string().min(1).max(100),
  /** The NSE symbol, when its close in today's list should be used. */
  symbol: z.string().min(1).max(30).nullable(),
  name: z.string().min(1).max(500),
  /** Funds can have parts of a unit. */
  quantity: z.number().finite().positive(),
  averagePrice: price,
  currency: z.string().regex(/^[A-Z]{3}$/, 'A currency code, such as USD'),
  sector: z.string().max(100),
  buyDate: date,
  /** Kronor for one unit of the currency on the day it was bought. */
  fxAtBuy: price,
  typedPrice: price.nullable(),
  typedPriceDate: date.nullable(),
  updatedAt: epochMs,
})

export type Holding = z.infer<typeof HoldingSchema>
