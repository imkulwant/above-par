import { z } from 'zod'
import {
  CostSettingsSchema,
  HoldingSchema,
  TradeSchema,
  type Holding,
  type Setting,
  type Trade,
  type WatchItem,
} from '../../domain/types'

// The Content-Security-Policy forbids generated code, which Zod otherwise uses
// to speed up parsing.
z.config({ jitless: true })

export const BACKUP_FORMAT = 'above-par-backup'
export const BACKUP_SCHEMA_VERSION = 1

// The largest time a JavaScript Date can hold.
const MAX_DATE_MS = 8.64e15
const DAY_MS = 86_400_000
const epochMs = z.number().int().nonnegative().max(MAX_DATE_MS)

const amount = z.number().finite().nonnegative()
const percent = (max: number) => amount.max(max)
const costSettings = CostSettingsSchema
const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

const entry = <K extends string, V extends z.ZodType>(key: K, value: V) =>
  z.strictObject({ key: z.literal(key), value, updatedAt: epochMs })

// Each setting has its own shape, and an unknown key is refused.
const setting = z.discriminatedUnion('key', [
  entry('onboarded', z.boolean()),
  entry('lastBackupAt', epochMs.nullable()),
  entry('costs', z.strictObject({ NSE: costSettings }).nullable()),
  entry(
    'account',
    z
      .strictObject({
        amount: amount.positive(),
        currency: z.enum(['INR', 'SEK']),
      })
      .nullable(),
  ),
  entry(
    'limits',
    z.strictObject({
      maxLossPct: percent(100).positive(),
      maxPositionPct: percent(100).positive(),
      maxOpenTrades: z.number().int().positive().max(100),
    }),
  ),
  entry('hold', z.union([5, 10, 20, 40, 60].map((h) => z.literal(h)))),
  entry(
    'rates',
    z.record(
      z.string().regex(/^[A-Z]{3}$/),
      z.strictObject({ sek: amount.positive(), date: localDate }),
    ),
  ),
])

const watched = z.strictObject({
  symbol: z.string().min(1).max(30),
  updatedAt: epochMs,
})

// Version 1 gained trades, holdings and the watchlist in Phase 6, so the
// version stays 1. A file saved before then has only settings: the rest
// reads as empty.
export const backupSchema = z.strictObject({
  format: z.literal(BACKUP_FORMAT),
  schemaVersion: z.literal(BACKUP_SCHEMA_VERSION),
  exportedAt: epochMs,
  appVersion: z.string().min(1).max(50),
  data: z.strictObject({
    trades: z.array(TradeSchema).default([]),
    holdings: z.array(HoldingSchema).default([]),
    watchlist: z.array(watched).default([]),
    settings: z.array(setting),
  }),
})

export interface BackupData {
  trades: Trade[]
  holdings: Holding[]
  watchlist: WatchItem[]
  settings: Setting[]
}

export interface Backup {
  format: typeof BACKUP_FORMAT
  schemaVersion: typeof BACKUP_SCHEMA_VERSION
  exportedAt: number
  appVersion: string
  data: BackupData
}

export type ParseResult =
  { ok: true; backup: Backup } | { ok: false; error: string }

/** Larger files are refused before they are read. Years of trades are far smaller. */
export const MAX_BACKUP_BYTES = 20 * 1024 * 1024

/** The latest time a file may name: a clock a day fast still passes. */
const latestAllowed = (now: number) => now + DAY_MS

/** Keeps text from the file short when it is echoed in a message. */
const clip = (text: string) =>
  text.length > 120 ? `${text.slice(0, 117)}…` : text

/**
 * Reads the text of a backup file. Nothing is written here: the result says
 * whether the file is one this app wrote and holds together, and why not.
 */
export function parseBackup(
  text: string,
  now: number = Date.now(),
): ParseResult {
  // Each character is at least one byte.
  if (text.length > MAX_BACKUP_BYTES)
    return { ok: false, error: 'This file is too large to be a backup.' }
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return { ok: false, error: 'This is not a backup file (it is not JSON).' }
  }
  const parsed = backupSchema.safeParse(json)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const where = issue?.path.length ? ` at ${issue.path.join('.')}` : ''
    return {
      ok: false,
      error: clip(
        `This is not a valid backup${where}: ${issue?.message ?? 'unknown problem'}.`,
      ),
    }
  }
  const backup = parsed.data as Backup
  const { trades, holdings, watchlist, settings } = backup.data
  // A time in the future would show as a wrong date, hide the backup reminder
  // or win every later merge.
  const times = [
    backup.exportedAt,
    ...settings.flatMap((s) =>
      s.key === 'lastBackupAt' && s.value !== null
        ? [s.updatedAt, s.value as number]
        : [s.updatedAt],
    ),
    ...trades.flatMap((t) => [t.createdAt, t.updatedAt, t.exitsSetAt ?? 0]),
    ...holdings.map((h) => h.updatedAt),
    ...watchlist.map((w) => w.updatedAt),
  ]
  if (times.some((t) => t > latestAllowed(now)))
    return { ok: false, error: 'The backup has dates in the future.' }
  const repeats = (keys: string[]) => new Set(keys).size !== keys.length
  if (repeats(settings.map((s) => s.key)))
    return { ok: false, error: 'The backup repeats a setting.' }
  if (
    repeats(trades.map((t) => t.id)) ||
    repeats(holdings.map((h) => h.id)) ||
    repeats(watchlist.map((w) => w.symbol))
  )
    return { ok: false, error: 'The backup repeats a record.' }
  return { ok: true, backup }
}
