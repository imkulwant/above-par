import { toLocalDate } from '../../domain/dates'
import { HoldingSchema, type Holding } from '../../domain/types'
import { db } from '../db'

export type NewHolding = Omit<Holding, 'id' | 'updatedAt'>

/** Checked as a whole: the schema, and no date after today. */
function checked(h: Holding, now: number): Holding {
  const holding = HoldingSchema.parse(h)
  const today = toLocalDate(now)
  if (holding.buyDate > today)
    throw new Error('The purchase date is after today.')
  if (holding.typedPriceDate !== null && holding.typedPriceDate > today)
    throw new Error('The date of the price is after today.')
  return holding
}

export async function addHolding(
  h: NewHolding,
  now: number = Date.now(),
): Promise<Holding> {
  const holding = checked(
    { ...h, id: crypto.randomUUID(), updatedAt: now },
    now,
  )
  await db.holdings.add(holding)
  return holding
}

/** Changes a holding, checked as a whole. A refused change leaves it as it was. */
export async function updateHolding(
  id: string,
  change: Partial<NewHolding>,
  now: number = Date.now(),
): Promise<Holding> {
  return db.transaction('rw', db.holdings, async () => {
    const stored = await db.holdings.get(id)
    if (!stored) throw new Error('This holding does not exist.')
    const holding = checked({ ...stored, ...change, id, updatedAt: now }, now)
    await db.holdings.put(holding)
    return holding
  })
}

export async function deleteHolding(id: string): Promise<void> {
  await db.holdings.delete(id)
}

/** By name. */
export async function listHoldings(): Promise<Holding[]> {
  const all = await db.holdings.toArray()
  return all.sort((a, b) => a.name.localeCompare(b.name))
}
