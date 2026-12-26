import { beforeEach, expect, test } from 'vitest'
import { resetDb } from '../../test/db'
import { db } from '../db'
import { hasUserData } from './database'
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
