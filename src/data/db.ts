import Dexie, { type EntityTable } from 'dexie'
import type { DataKey, Setting, Trade, WatchItem } from '../domain/types'

// The name of the database inside the browser. GitHub Pages serves every one
// of the owner's project sites from one origin, so this name must not clash
// with the databases of the other apps next to it.
export const DB_NAME = 'above-par'

export class AboveParDb extends Dexie {
  settings!: EntityTable<Setting, 'key'>
  keys!: EntityTable<DataKey, 'id'>
  watchlist!: EntityTable<WatchItem, 'symbol'>
  trades!: EntityTable<Trade, 'id'>

  constructor(name: string = DB_NAME) {
    super(name)
    // Version 1 declares every table of docs/PLAN.md, so later phases need no
    // migration just to add a table. The entry date sits inside the stored
    // plan, hence the index `plan.entryDate`. Settings, keys, the watchlist and
    // trades have a type; holdings get theirs with their phase.
    this.version(1).stores({
      trades: 'id, planId, symbol, status, plan.entryDate',
      holdings: 'id, symbol',
      watchlist: 'symbol',
      settings: 'key',
      keys: 'id',
    })
  }
}

// UI code never imports this directly: it goes through src/data/repositories.
export const db = new AboveParDb()
