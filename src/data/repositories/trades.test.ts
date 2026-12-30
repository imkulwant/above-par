import { beforeEach, expect, test } from 'vitest'
import { exampleNewTrade as alfa } from '../../test/exampleTrade'
import { resetDb } from '../../test/db'
import { db } from '../db'
import {
  addTrade,
  deleteTrade,
  getTrade,
  listCheckedTrades,
  listTrades,
  openTradeCount,
  updateTrade,
} from './trades'

beforeEach(resetDb)

test('the same plan as paper and real, and the stock bought again, are three trades', async () => {
  const paper = await addTrade({ ...alfa, kind: 'paper' })
  const real = await addTrade({ ...alfa, kind: 'real' })
  await updateTrade(paper.id, {
    status: 'closed',
    exit: 1075,
    exitDate: '2027-01-15',
    exitReason: 'target',
  })
  const again = await addTrade({
    ...alfa,
    kind: 'real',
    planId: '2027-02-10-ALFA-20',
  })
  expect(new Set([paper.id, real.id, again.id]).size).toBe(3)
  expect(paper.planId).toBe(real.planId)
  // Closing one leaves the other alone.
  expect((await getTrade(real.id))?.status).toBe('open')
  expect((await getTrade(paper.id))?.status).toBe('closed')
})

test('refuses a trade that does not hold together', async () => {
  await expect(
    addTrade({ ...alfa, status: 'open', fill: null }),
  ).rejects.toThrow()
  await expect(
    addTrade({ ...alfa, status: 'closed', exit: null }),
  ).rejects.toThrow()
  await expect(addTrade({ ...alfa, shares: 1.5 })).rejects.toThrow()
  await expect(addTrade({ ...alfa, fill: 0 })).rejects.toThrow()
  await expect(addTrade({ ...alfa, notes: 'x'.repeat(5001) })).rejects.toThrow()
  expect(await listTrades()).toEqual([])
})

test('an update keeps the id and the creation time, and a refused one changes nothing', async () => {
  const trade = await addTrade(alfa, 1000)
  const changed = await updateTrade(trade.id, { notes: 'Bought early' }, 2000)
  expect(changed).toMatchObject({
    id: trade.id,
    createdAt: 1000,
    updatedAt: 2000,
    notes: 'Bought early',
  })
  await expect(updateTrade(trade.id, { fill: null })).rejects.toThrow()
  expect(await getTrade(trade.id)).toEqual(changed)
})

test('the newest entry date comes first, and a trade can be deleted', async () => {
  const early = await addTrade(alfa)
  const late = await addTrade({
    ...alfa,
    plan: { ...alfa.plan, entryDate: '2027-02-10' },
  })
  expect((await listTrades()).map((t) => t.id)).toEqual([late.id, early.id])
  await deleteTrade(late.id)
  expect((await listTrades()).map((t) => t.id)).toEqual([early.id])
})

test('ordered and open trades count against the limit, per kind', async () => {
  await addTrade({ ...alfa, kind: 'paper', status: 'ordered', fill: null })
  await addTrade({ ...alfa, kind: 'paper' })
  await addTrade({ ...alfa, kind: 'real' })
  await addTrade({
    ...alfa,
    kind: 'paper',
    status: 'closed',
    exit: 1075,
    exitDate: '2027-01-15',
    exitReason: 'target',
  })
  expect(await openTradeCount('paper')).toBe(2)
  expect(await openTradeCount('real')).toBe(1)
})

test('the checked list has the same order as the plain one', async () => {
  for (const [entryDate, kind] of [
    ['2027-01-12', 'paper'],
    ['2027-02-10', 'paper'],
    ['2027-01-12', 'real'],
  ] as const)
    await addTrade({ ...alfa, kind, plan: { ...alfa.plan, entryDate } })
  expect((await listCheckedTrades()).map((t) => t.id)).toEqual(
    (await listTrades()).map((t) => t.id),
  )
})

test('a damaged trade is left out of the plain list, and the checked one says so', async () => {
  const good = await addTrade(alfa)
  // Not written by the app: a record without its plan.
  await db.trades.put({ ...good, id: 'damaged', plan: null as never })
  expect((await listTrades()).map((t) => t.id)).toEqual([good.id])
  await expect(listCheckedTrades()).rejects.toThrow(
    '1 stored trade(s) are damaged.',
  )
})
