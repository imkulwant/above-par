import type { EpochMs, SettingValues } from '../../domain/types'
import { db } from '../db'

export type { SettingValues }
export type SettingKey = keyof SettingValues

export const SETTING_DEFAULTS: SettingValues = {
  costs: null,
  account: null,
  limits: { maxLossPct: 1, maxPositionPct: 25, maxOpenTrades: 5 },
  hold: 20,
  onboarded: false,
  lastBackupAt: null,
  rates: {},
}

/** The stored value, or the default when the setting was never written. */
export async function getSetting<K extends SettingKey>(
  key: K,
): Promise<SettingValues[K]> {
  const row = await db.settings.get(key)
  return row ? (row.value as SettingValues[K]) : SETTING_DEFAULTS[key]
}

export async function setSetting<K extends SettingKey>(
  key: K,
  value: SettingValues[K],
): Promise<void> {
  await db.settings.put({ key, value, updatedAt: Date.now() })
}

/** Stores the answers of the first use and marks it done, in one write. */
export async function completeOnboarding(
  v: Pick<SettingValues, 'costs' | 'account' | 'hold'>,
): Promise<void> {
  const updatedAt: EpochMs = Date.now()
  await db.settings.bulkPut([
    { key: 'costs', value: v.costs, updatedAt },
    { key: 'account', value: v.account, updatedAt },
    { key: 'hold', value: v.hold, updatedAt },
    { key: 'onboarded', value: true, updatedAt },
  ])
}

export function accountInRupees(
  account: NonNullable<SettingValues['account']>,
  perSek: number,
): number {
  return account.currency === 'SEK' ? account.amount * perSek : account.amount
}
