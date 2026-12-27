// The only way the app reads the published data. It fetches the manifest and
// the files, opens them with the stored key, checks them against the contract
// and falls back to the last copy that opened when the newest cannot be had.
import type { z } from 'zod'
import {
  CompaniesSchema,
  LatestSchema,
  PricesSchema,
  ProbeSchema,
  RecordSchema,
  type Companies,
  type DataFileName,
  type Latest,
  type Manifest,
  type Prices,
  type Probe,
  type RecordMonth,
} from '../../domain/contract.ts'
import type { DataKey } from '../../domain/types'
import { deleteDataKey, getDataKey, setDataKey } from '../repositories/keys'
import { deriveKey, openFile } from './crypto'
import { createLoader, type LoaderEnv, type PathStorage } from './loader'

export type FileResult<T> =
  /** `saved`: the newest file could not be fetched, and this is the last copy that opened. */
  | { status: 'ready'; value: T; generatedAt: string; saved: boolean }
  | { status: 'locked'; reason: 'no_key' | 'passphrase_changed' }
  | { status: 'missing' }
  | { status: 'offline' }
  | { status: 'error'; message: string }

export interface DataClient {
  unlock(passphrase: string): Promise<'ok' | 'wrong' | 'offline' | 'no_data'>
  lock(): Promise<void>
  access(): Promise<'open' | 'no_key' | 'passphrase_changed'>
  /** Fetches the manifest again; true if it changed. */
  refresh(): Promise<boolean>
  latest(): Promise<FileResult<Latest>>
  prices(): Promise<FileResult<Prices>>
  companies(): Promise<FileResult<Companies>>
  record(month: string): Promise<FileResult<RecordMonth>>
  recordMonths(): Promise<string[]>
  /** Phase 1 to 4 only. */
  probe(): Promise<FileResult<Probe>>
}

const UNEXPECTED_FORM = 'The data has an unexpected form. Update the app.'
const DAMAGED = 'A data file could not be opened. Check for new data.'
const NOT_LOADED = 'The newest data could not be loaded.'

const fromBase64 = (text: string) =>
  Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

/** A different salt or number of rounds means a new passphrase was set. */
const keyFits = (key: DataKey, manifest: Manifest) =>
  key.salt === manifest.salt && key.iterations === manifest.iterations

type Attempt<T> =
  | { kind: 'done'; result: FileResult<T> }
  | { kind: 'missing' }
  | { kind: 'offline' }

export function createDataClient(env: LoaderEnv): DataClient {
  const loader = createLoader(env)
  /** The manifest last fetched, kept until it is fetched again. */
  let manifest: Manifest | null = null

  async function fetchManifest(): Promise<Manifest | 'missing' | 'offline'> {
    const outcome = await loader.manifest()
    if (typeof outcome !== 'string') manifest = outcome
    return outcome
  }

  async function knownManifest() {
    return manifest ?? fetchManifest()
  }

  /** Fetches and opens one path. `done` also covers a damaged or ill-formed file. */
  async function attempt<T>(
    key: DataKey,
    name: DataFileName,
    schema: z.ZodType<T>,
    path: string,
    generatedAt: string,
    saved: boolean,
  ): Promise<Attempt<T>> {
    const fetched = await loader.file(path)
    if (fetched.kind !== 'ok') return fetched
    let json: unknown
    try {
      json = await openFile(key.key, name, fetched.bytes)
    } catch {
      return { kind: 'done', result: { status: 'error', message: DAMAGED } }
    }
    const parsed = schema.safeParse(json)
    if (!parsed.success)
      return {
        kind: 'done',
        result: { status: 'error', message: UNEXPECTED_FORM },
      }
    // Saved only now, after the file opened and passed the contract.
    loader.save(name, { path, generatedAt })
    return {
      kind: 'done',
      result: { status: 'ready', value: parsed.data, generatedAt, saved },
    }
  }

  async function load<T>(
    name: DataFileName,
    schema: z.ZodType<T>,
  ): Promise<FileResult<T>> {
    const key = await getDataKey()
    if (!key) return { status: 'locked', reason: 'no_key' }

    let offline = false
    const tried = new Set<string>()
    let current = await knownManifest()
    if (current === 'offline') offline = true

    // Tries the path the manifest names. If it is gone, the site was updated
    // while the app was open: fetch the manifest again and retry once.
    for (let round = 0; round < 2 && typeof current !== 'string'; round++) {
      if (!keyFits(key, current))
        return { status: 'locked', reason: 'passphrase_changed' }
      const path = current.files[name]
      if (path === undefined) return { status: 'missing' }
      tried.add(path)
      const result = await attempt(
        key,
        name,
        schema,
        path,
        current.generatedAt,
        false,
      )
      if (result.kind === 'done') return result.result
      if (result.kind === 'offline') {
        offline = true
        break
      }
      if (round === 0) {
        current = await fetchManifest()
        if (current === 'offline') offline = true
      }
    }

    // The newest could not be had: show the last copy that opened.
    const saved = loader.saved(name)
    if (saved && !tried.has(saved.path)) {
      const result = await attempt(
        key,
        name,
        schema,
        saved.path,
        saved.generatedAt,
        true,
      )
      if (result.kind === 'done') return result.result
      if (result.kind === 'offline') offline = true
    }
    if (offline) return { status: 'offline' }
    if (current === 'missing' && !saved) return { status: 'missing' }
    return { status: 'error', message: NOT_LOADED }
  }

  return {
    async unlock(passphrase) {
      const fetched = await fetchManifest()
      if (fetched === 'offline') return 'offline'
      if (fetched === 'missing') return 'no_data'
      // The passphrase is tried on the list, or on the probe before there is one.
      const name: DataFileName | null =
        fetched.files.latest !== undefined
          ? 'latest'
          : fetched.files.probe !== undefined
            ? 'probe'
            : null
      if (!name) return 'no_data'
      const file = await loader.file(fetched.files[name]!)
      if (file.kind === 'offline') return 'offline'
      if (file.kind === 'missing') return 'no_data'
      const key = await deriveKey(
        passphrase,
        fromBase64(fetched.salt),
        fetched.iterations,
      )
      try {
        await openFile(key, name, file.bytes)
      } catch {
        return 'wrong'
      }
      // Paths saved under an earlier key no longer open.
      loader.clearSaved()
      await setDataKey({
        id: 'data',
        key,
        salt: fetched.salt,
        iterations: fetched.iterations,
      })
      return 'ok'
    },

    async lock() {
      await deleteDataKey()
      loader.clearSaved()
    },

    async access() {
      const key = await getDataKey()
      if (!key) return 'no_key'
      const current = await knownManifest()
      if (typeof current !== 'string' && !keyFits(key, current))
        return 'passphrase_changed'
      return 'open'
    },

    async refresh() {
      const before = manifest
      const fetched = await fetchManifest()
      if (typeof fetched === 'string') return false
      return JSON.stringify(before) !== JSON.stringify(fetched)
    },

    latest: () => load('latest', LatestSchema),
    prices: () => load('prices', PricesSchema),
    companies: () => load('companies', CompaniesSchema),
    record: (month) => load(`record-${month}`, RecordSchema),
    probe: () => load('probe', ProbeSchema),

    async recordMonths() {
      const current = await knownManifest()
      const names =
        typeof current === 'string'
          ? loader.savedNames()
          : Object.keys(current.files)
      return names
        .filter((name) => name.startsWith('record-'))
        .map((name) => name.slice('record-'.length))
        .sort()
    },
  }
}

/** `localStorage`, looked up on each call, so blocked storage never throws here. */
const browserStorage: PathStorage = {
  getItem: (key) => {
    try {
      return globalThis.localStorage?.getItem(key) ?? null
    } catch {
      return null
    }
  },
  setItem: (key, value) => globalThis.localStorage?.setItem(key, value),
  removeItem: (key) => globalThis.localStorage?.removeItem(key),
}

export const dataClient: DataClient = createDataClient({
  fetch: (input, init) => globalThis.fetch(input, init),
  base: import.meta.env.BASE_URL,
  storage: browserStorage,
})
