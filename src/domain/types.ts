// Types shared by every layer. Later phases add trades, holdings and the rest.
import type { Hold } from './contract.ts'
import type { CostSettings } from './costs.ts'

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
