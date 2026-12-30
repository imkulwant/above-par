import { beforeEach, expect, test } from 'vitest'
import { resetDb } from '../../test/db'
import { db } from '../db'
import { hasUserData, oldestChangeSince } from './database'
import { setSetting } from './settings'

beforeEach(resetDb)

test('declares every table of the spec', () => {
  expect(db.tables.map((t) => t.name).sort()).toEqual([
    'holdings',
    'keys',
    'settings',
    'trades',
    'watchlist',
  ])
})

test('hasUserData is false on a new device and true with one holding', async () => {
  expect(await hasUserData()).toBe(false)
  await db.table('holdings').put({ id: 'h1', symbol: 'ALFA' })
  expect(await hasUserData()).toBe(true)
})

test('hasUserData is true with a trade, a watched stock, or once onboarded', async () => {
  await db.table('trades').put({ id: 't1' })
  expect(await hasUserData()).toBe(true)
  await resetDb()
  await db.table('watchlist').put({ symbol: 'BETA' })
  expect(await hasUserData()).toBe(true)
  await resetDb()
  await setSetting('onboarded', false)
  expect(await hasUserData()).toBe(false)
  await setSetting('onboarded', true)
  expect(await hasUserData()).toBe(true)
})

test('the oldest change since the last backup, in trades, holdings and the watchlist', async () => {
  expect(await oldestChangeSince(null)).toBeNull()
  await db.table('trades').put({ id: 't1', updatedAt: 300 })
  await db.table('holdings').put({ id: 'h1', updatedAt: 200 })
  await db.table('watchlist').put({ symbol: 'BETA', updatedAt: 100 })
  expect(await oldestChangeSince(null)).toBe(100)
  expect(await oldestChangeSince(100)).toBe(200)
  expect(await oldestChangeSince(250)).toBe(300)
  expect(await oldestChangeSince(300)).toBeNull()
})
