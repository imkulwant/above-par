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
