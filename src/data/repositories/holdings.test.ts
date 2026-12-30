import { beforeEach, expect, test } from 'vitest'
import { resetDb } from '../../test/db'
import {
  addHolding,
  deleteHolding,
  listHoldings,
  updateHolding,
  type NewHolding,
} from './holdings'

beforeEach(resetDb)

/** Mon 11 Jan 2027, 14:00 in Stockholm. */
const NOW = Date.parse('2027-01-11T14:00:00+01:00')

const fund: NewHolding = {
  symbol: null,
  name: 'Index fund',
  quantity: 50,
  averagePrice: 200,
  currency: 'SEK',
  sector: 'Funds',
  buyDate: '2026-06-01',
  fxAtBuy: 1,
  typedPrice: 220,
  typedPriceDate: '2027-01-08',
}

test('a holding is stored, changed and deleted', async () => {
  const added = await addHolding(fund, NOW)
  expect(added).toMatchObject({ ...fund, updatedAt: NOW })
  const changed = await updateHolding(added.id, { typedPrice: 230 }, NOW + 1)
  expect(changed).toMatchObject({ id: added.id, typedPrice: 230 })
  expect(await listHoldings()).toEqual([changed])
  await deleteHolding(added.id)
  expect(await listHoldings()).toEqual([])
})

test('refuses quantity 0, a future purchase date and a wrong currency', async () => {
  await expect(addHolding({ ...fund, quantity: 0 }, NOW)).rejects.toThrow()
  await expect(
    addHolding({ ...fund, buyDate: '2027-01-12' }, NOW),
  ).rejects.toThrow()
  await expect(addHolding({ ...fund, currency: 'usd' }, NOW)).rejects.toThrow()
  await expect(addHolding({ ...fund, currency: 'EURO' }, NOW)).rejects.toThrow()
  const added = await addHolding(fund, NOW)
  await expect(
    updateHolding(added.id, { buyDate: '2027-02-01' }, NOW),
  ).rejects.toThrow()
  expect(await listHoldings()).toEqual([added])
})
