// Types shared by every layer. Later phases add trades, holdings and the rest.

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
