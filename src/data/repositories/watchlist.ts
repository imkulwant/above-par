import { db } from '../db'

export async function isWatched(symbol: string): Promise<boolean> {
  return (await db.watchlist.get(symbol)) !== undefined
}

/** Watches the stock, or stops watching it. Returns the new state. */
export async function toggleWatched(symbol: string): Promise<boolean> {
  return db.transaction('rw', db.watchlist, async () => {
    if (await db.watchlist.get(symbol)) {
      await db.watchlist.delete(symbol)
      return false
    }
    await db.watchlist.put({ symbol, updatedAt: Date.now() })
    return true
  })
}

/** In alphabetical order. */
export async function watchedSymbols(): Promise<string[]> {
  return (await db.watchlist.orderBy('symbol').keys()) as string[]
}
