import type { EpochMs } from '../../domain/types'
import { db } from '../db'

// Phase 5 adds costs, account, limits, hold and rates.
export interface SettingValues {
  /** Set once the welcome screen has been completed. */
  onboarded: boolean
  /** When a JSON backup last reached Kul. */
  lastBackupAt: EpochMs | null
}

export type SettingKey = keyof SettingValues

export const SETTING_DEFAULTS: SettingValues = {
  onboarded: false,
  lastBackupAt: null,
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
