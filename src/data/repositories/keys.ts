import type { DataKey } from '../../domain/types'
import { db } from '../db'

/** The stored key that opens the data files, or null on a locked device. */
export async function getDataKey(): Promise<DataKey | null> {
  return (await db.keys.get('data')) ?? null
}

export async function setDataKey(key: DataKey): Promise<void> {
  await db.keys.put(key)
}

export async function deleteDataKey(): Promise<void> {
  await db.keys.delete('data')
}
