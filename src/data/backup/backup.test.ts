import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetDb } from '../../test/db'
import { db } from '../db'
import { getSetting, setSetting } from '../repositories/settings'
import { backupFileName, buildBackup, serializeBackup } from './export'
import { mergeBackup, replaceWithBackup, summariseBackup } from './import'
import { parseBackup, type Backup } from './schema'

const NOW = Date.UTC(2026, 11, 26, 12)

const fileWith = (settings: unknown[], extra: object = {}) =>
  JSON.stringify({
    format: 'above-par-backup',
    schemaVersion: 1,
    exportedAt: NOW,
    appVersion: '0.1.0',
    data: { settings },
    ...extra,
  })

const parsed = (text: string): Backup => {
  const result = parseBackup(text, NOW)
  if (!result.ok) throw new Error(result.error)
  return result.backup
}

beforeEach(async () => {
  // setSetting stamps the real time, so the clock is fixed at NOW.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  await resetDb()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('backup', () => {
  it('names and builds a backup', async () => {
    expect(backupFileName(NOW)).toBe('above-par-2026-12-26.json')
    expect(await buildBackup('0.1.0', NOW)).toEqual({
      format: 'above-par-backup',
      schemaVersion: 1,
      exportedAt: NOW,
      appVersion: '0.1.0',
      data: {
        settings: [{ key: 'lastBackupAt', value: NOW, updatedAt: NOW }],
      },
    })
  })

  it('the data key never enters a backup', async () => {
    await db.table('keys').put({ id: 'data', salt: 'c2FsdA==' })
    expect(serializeBackup(await buildBackup('0.1.0', NOW))).not.toContain(
      'c2FsdA==',
    )
  })

  it('survives export, clearing the device and import unchanged', async () => {
    await setSetting('onboarded', true)
    const backup = parsed(serializeBackup(await buildBackup('0.1.0', NOW)))
    await resetDb()
    await replaceWithBackup(backup)
    expect(await getSetting('onboarded')).toBe(true)
    expect(await getSetting('lastBackupAt')).toBe(NOW)
    expect(summariseBackup(backup)).toEqual({
      settings: 2,
      exportedAt: NOW,
      appVersion: '0.1.0',
    })
  })

  it('merge takes a newer setting, keeps the stored one on a tie, and never takes the last backup time', async () => {
    await db.settings.bulkPut([
      { key: 'onboarded', value: false, updatedAt: 10 },
      { key: 'lastBackupAt', value: 1, updatedAt: 1 },
    ])
    const newer = parsed(
      fileWith([
        { key: 'onboarded', value: true, updatedAt: 20 },
        { key: 'lastBackupAt', value: 99, updatedAt: 99 },
      ]),
    )
    expect(await mergeBackup(newer)).toBe(1)
    expect(await getSetting('onboarded')).toBe(true)
    expect(await getSetting('lastBackupAt')).toBe(1)

    const tie = parsed(
      fileWith([{ key: 'onboarded', value: false, updatedAt: 20 }]),
    )
    expect(await mergeBackup(tie)).toBe(0)
    expect(await getSetting('onboarded')).toBe(true)
  })
})

describe('parseBackup', () => {
  it('refuses the file of another app', () => {
    const other = JSON.stringify({
      format: 'sfi-prep-backup',
      schemaVersion: 1,
      exportedAt: NOW,
      appVersion: '1',
      data: { settings: [] },
    })
    expect(parseBackup(other, NOW).ok).toBe(false)
  })

  it('accepts an empty backup', () => {
    expect(parseBackup(fileWith([]), NOW).ok).toBe(true)
  })

  it.each([
    ['not JSON', 'nope'],
    ['an unknown version', fileWith([], { schemaVersion: 2 })],
    [
      'an unknown setting',
      fileWith([{ key: 'colour', value: 'red', updatedAt: 1 }]),
    ],
    ['an unknown field', fileWith([], { extra: 1 })],
  ])('refuses %s', (_, text) => {
    expect(parseBackup(text, NOW).ok).toBe(false)
  })

  it('refuses dates in the future, which would hide the backup reminder', () => {
    const later = NOW + 2 * 86_400_000
    const result = parseBackup(
      fileWith([{ key: 'lastBackupAt', value: later, updatedAt: NOW }]),
      NOW,
    )
    expect(result).toEqual({
      ok: false,
      error: 'The backup has dates in the future.',
    })
  })

  it('refuses a repeated setting', () => {
    const result = parseBackup(
      fileWith([
        { key: 'onboarded', value: true, updatedAt: 1 },
        { key: 'onboarded', value: false, updatedAt: 2 },
      ]),
      NOW,
    )
    expect(result).toEqual({
      ok: false,
      error: 'The backup repeats a setting.',
    })
  })

  it('keeps an error message short', () => {
    const long = 'x'.repeat(500)
    const result = parseBackup(fileWith([], { appVersion: long }), NOW)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.length).toBeLessThanOrEqual(120)
  })
})
