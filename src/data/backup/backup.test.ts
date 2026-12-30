import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetDb } from '../../test/db'
import { exampleTrade } from '../../test/exampleTrade'
import type { Holding } from '../../domain/types'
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
    data: { trades: [], holdings: [], watchlist: [], settings },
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
        trades: [],
        holdings: [],
        watchlist: [],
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
      trades: 0,
      holdings: 0,
      watched: 0,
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
      data: { trades: [], holdings: [], watchlist: [], settings: [] },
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
    ['a newer version', fileWith([], { schemaVersion: 2 })],
    [
      'a trade that does not hold together',
      JSON.stringify({
        ...JSON.parse(fileWith([])),
        data: {
          trades: [{ ...exampleTrade, fill: null }],
          holdings: [],
          watchlist: [],
          settings: [],
        },
      }),
    ],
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

const fund: Holding = {
  id: 'fund',
  symbol: null,
  name: 'Index fund',
  quantity: 50,
  averagePrice: 200,
  currency: 'SEK',
  sector: 'Funds',
  buyDate: '2026-06-01',
  fxAtBuy: 1,
  typedPrice: 220,
  typedPriceDate: '2026-12-20',
  updatedAt: 100,
}

/** Every table but the key, as stored. */
const tables = async () => ({
  trades: await db.trades.toArray(),
  holdings: await db.holdings.toArray(),
  watchlist: await db.watchlist.toArray(),
  settings: await db.settings.toArray(),
})

async function fillDevice() {
  await db.trades.bulkPut([
    { ...exampleTrade, createdAt: 50, updatedAt: 50 },
    { ...exampleTrade, id: 'paper', kind: 'paper', updatedAt: 60 },
  ])
  await db.holdings.put(fund)
  await db.watchlist.bulkPut([
    { symbol: 'BETA', updatedAt: 70 },
    { symbol: 'GAMMA', updatedAt: 80 },
  ])
  await setSetting('onboarded', true)
  await setSetting('lastBackupAt', NOW)
  await db.table('keys').put({ id: 'data', salt: 'c2FsdA==', iterations: 1 })
}

describe('a backup of everything', () => {
  it('restored into an empty device gives equal tables, and keeps the key', async () => {
    await fillDevice()
    const before = await tables()
    const text = serializeBackup(await buildBackup('0.1.0', NOW))
    expect(text).not.toContain('"keys"')
    expect(text.toLowerCase()).not.toContain('passphrase')
    await db.trades.clear()
    await db.holdings.clear()
    await db.watchlist.clear()
    await db.settings.clear()
    await replaceWithBackup(parsed(text))
    expect(await tables()).toEqual(before)
    expect(await db.table('keys').count()).toBe(1)
    expect(summariseBackup(parsed(text))).toMatchObject({
      trades: 2,
      holdings: 1,
      watched: 2,
      settings: 2,
    })
  })

  it('merge keeps the newer copy in both directions, and deletes nothing', async () => {
    await fillDevice()
    const file = parsed(
      JSON.stringify({
        ...JSON.parse(fileWith([])),
        data: {
          trades: [
            { ...exampleTrade, notes: 'from the file', updatedAt: 90 },
            { ...exampleTrade, id: 'paper', kind: 'paper', updatedAt: 10 },
            { ...exampleTrade, id: 'new', updatedAt: 10 },
          ],
          holdings: [{ ...fund, quantity: 60, updatedAt: 190 }],
          watchlist: [{ symbol: 'BETA', updatedAt: 1 }],
          settings: [],
        },
      }),
    )
    expect(await mergeBackup(file)).toBe(3)
    expect((await db.trades.get(exampleTrade.id))?.notes).toBe('from the file')
    expect((await db.trades.get('paper'))?.updatedAt).toBe(60)
    expect(await db.trades.count()).toBe(3)
    expect((await db.holdings.get('fund'))?.quantity).toBe(60)
    expect((await db.watchlist.get('BETA'))?.updatedAt).toBe(70)
    expect(await db.watchlist.count()).toBe(2)
  })

  it('replace takes the last backup time from the file', async () => {
    await fillDevice()
    await replaceWithBackup(
      parsed(fileWith([{ key: 'lastBackupAt', value: 5, updatedAt: 5 }])),
    )
    expect(await getSetting('lastBackupAt')).toBe(5)
    expect(await db.trades.count()).toBe(0)
  })

  it('refuses a file over 20 MB, and a trade or star in the future', () => {
    const big = fileWith([], { appVersion: '1' }).replace(
      '"appVersion":"1"',
      `"appVersion":"1","pad":"${'x'.repeat(20 * 1024 * 1024)}"`,
    )
    expect(parseBackup(big, NOW)).toEqual({
      ok: false,
      error: 'This file is too large to be a backup.',
    })
    const later = NOW + 2 * 86_400_000
    const withData = (data: object) =>
      parseBackup(
        JSON.stringify({
          ...JSON.parse(fileWith([])),
          data: {
            trades: [],
            holdings: [],
            watchlist: [],
            settings: [],
            ...data,
          },
        }),
        NOW,
      )
    expect(
      withData({ trades: [{ ...exampleTrade, updatedAt: later }] }).ok,
    ).toBe(false)
    expect(
      withData({ watchlist: [{ symbol: 'BETA', updatedAt: later }] }).ok,
    ).toBe(false)
    expect(
      withData({
        trades: [exampleTrade, exampleTrade],
      }),
    ).toEqual({ ok: false, error: 'The backup repeats a record.' })
  })
})

it('opens a backup saved before trades, holdings and stars were in it', () => {
  const old = JSON.stringify({
    format: 'above-par-backup',
    schemaVersion: 1,
    exportedAt: NOW,
    appVersion: '0.1.0',
    data: { settings: [{ key: 'onboarded', value: true, updatedAt: 1 }] },
  })
  expect(parsed(old).data).toEqual({
    trades: [],
    holdings: [],
    watchlist: [],
    settings: [{ key: 'onboarded', value: true, updatedAt: 1 }],
  })
})
