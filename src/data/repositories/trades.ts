import { TradeSchema, type NewTrade, type Trade } from '../../domain/types'
import { db } from '../db'

export type { NewTrade }

/** Records a trade. It is checked first: one that does not hold together is refused. */
export async function addTrade(
  t: NewTrade,
  now: number = Date.now(),
): Promise<Trade> {
  const trade = TradeSchema.parse({
    ...t,
    id: crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
  })
  await db.trades.add(trade)
  return trade
}

/** Changes a trade, checked as a whole. A refused change leaves it as it was. */
export async function updateTrade(
  id: string,
  change: Partial<NewTrade>,
  now: number = Date.now(),
): Promise<Trade> {
  return db.transaction('rw', db.trades, async () => {
    const stored = await db.trades.get(id)
    if (!stored) throw new Error('This trade does not exist.')
    const trade = TradeSchema.parse({
      ...stored,
      ...change,
      id,
      createdAt: stored.createdAt,
      updatedAt: now,
    })
    await db.trades.put(trade)
    return trade
  })
}

export async function deleteTrade(id: string): Promise<void> {
  await db.trades.delete(id)
}

export async function getTrade(id: string): Promise<Trade | undefined> {
  return db.trades.get(id)
}

/** Newest entry date first. */
export async function listTrades(): Promise<Trade[]> {
  return db.trades.orderBy('plan.entryDate').reverse().toArray()
}

/** Ordered and bought trades of one kind: each takes a place in Kul's own limit. */
export async function openTradeCount(kind: Trade['kind']): Promise<number> {
  return db.trades
    .where('status')
    .anyOf('ordered', 'open')
    .filter((t) => t.kind === kind)
    .count()
}
