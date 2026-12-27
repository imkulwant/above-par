import { beforeEach, expect, test } from 'vitest'
import cases from '../../../fixtures/costs/cases.json'
import type { CostSettings } from '../../domain/costs'
import { resetDb } from '../../test/db'
import { buildBackup, serializeBackup } from '../backup/export'
import { parseBackup } from '../backup/schema'
import { db } from '../db'
import {
  accountInRupees,
  completeOnboarding,
  getSetting,
  setSetting,
} from './settings'

beforeEach(resetDb)

const costs = { NSE: cases[0]!.costs as CostSettings }

test('an unwritten setting gives its default', async () => {
  expect(await getSetting('hold')).toBe(20)
  expect(await getSetting('limits')).toEqual({
    maxLossPct: 1,
    maxPositionPct: 25,
    maxOpenTrades: 5,
  })
  expect(await getSetting('costs')).toBeNull()
  expect(await getSetting('account')).toBeNull()
  expect(await getSetting('rates')).toEqual({})
})

test('completing the first use stores four keys at one time', async () => {
  await completeOnboarding({
    costs,
    account: { amount: 500000, currency: 'INR' },
    hold: 40,
  })
  const rows = await db.settings.toArray()
  expect(rows.map((r) => r.key).sort()).toEqual([
    'account',
    'costs',
    'hold',
    'onboarded',
  ])
  expect(new Set(rows.map((r) => r.updatedAt)).size).toBe(1)
  expect(await getSetting('onboarded')).toBe(true)
  expect(await getSetting('hold')).toBe(40)
})

test('an account in kronor in rupees', () => {
  expect(accountInRupees({ amount: 60000, currency: 'SEK' }, 8.832)).toBe(
    529920,
  )
  expect(accountInRupees({ amount: 500000, currency: 'INR' }, 8.832)).toBe(
    500000,
  )
})

test('a backup after the first use can be read back', async () => {
  await completeOnboarding({
    costs,
    account: { amount: 60000, currency: 'SEK' },
    hold: 20,
  })
  await setSetting('limits', {
    maxLossPct: 0.5,
    maxPositionPct: 20,
    maxOpenTrades: 3,
  })
  await setSetting('rates', { USD: { sek: 10.5, date: '2027-01-11' } })
  const text = serializeBackup(await buildBackup('test', 1_800_000_000_000))
  expect(parseBackup(text, 1_800_000_000_000)).toMatchObject({ ok: true })
})

test('a backup with an unknown setting is refused', async () => {
  await db.settings.put({ key: 'colour', value: 'blue', updatedAt: 1 })
  const text = serializeBackup(await buildBackup('test', 1_800_000_000_000))
  expect(parseBackup(text, 1_800_000_000_000)).toMatchObject({ ok: false })
})
