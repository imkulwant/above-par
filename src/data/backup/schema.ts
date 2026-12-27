import { z } from 'zod'
import type { Setting } from '../../domain/types'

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
const costSettings = z.strictObject({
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

export const backupSchema = z.strictObject({
  format: z.literal(BACKUP_FORMAT),
  schemaVersion: z.literal(BACKUP_SCHEMA_VERSION),
  exportedAt: epochMs,
  appVersion: z.string().min(1).max(50),
  data: z.strictObject({
    settings: z.array(setting),
  }),
})

// Phase 6 adds trades, holdings and watchlist.
export interface BackupData {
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
  // A time in the future would show as a wrong date, hide the backup reminder
  // or win every later merge.
  const times = [
    backup.exportedAt,
    ...backup.data.settings.flatMap((s) =>
      s.key === 'lastBackupAt' && s.value !== null
        ? [s.updatedAt, s.value as number]
        : [s.updatedAt],
    ),
  ]
  if (times.some((t) => t > latestAllowed(now)))
    return { ok: false, error: 'The backup has dates in the future.' }
  const keys = backup.data.settings.map((s) => s.key)
  if (new Set(keys).size !== keys.length)
    return { ok: false, error: 'The backup repeats a setting.' }
  return { ok: true, backup }
}
