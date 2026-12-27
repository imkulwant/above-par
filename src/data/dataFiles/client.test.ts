import { beforeEach, describe, expect, test } from 'vitest'
import latest from '../../../fixtures/contract/latest.json'
import probe from '../../../fixtures/contract/probe.json'
import { deriveKey, sealFile } from '../../../scripts/lib/crypto.mjs'
import { resetDb } from '../../test/db'
import { db } from '../db'
import { createDataClient, type DataClient } from './client'

const BASE = '/above-par/'
const PASS = 'a-test-passphrase-of-some-length'
const NEW_PASS = 'the-new-passphrase-after-a-change'
// Low, so the tests stay fast. The manifest says how many rounds to use.
const ROUNDS = 1000

type Entry = Uint8Array | 404 | 'down'

/** A site that maps a path under data/ to bytes, a 404 or no answer, and records every request. */
function fakeSite() {
  const files = new Map<string, Entry>()
  const requests: string[] = []
  let down = false
  const fetch = (async (input: RequestInfo | URL) => {
    const url = String(input)
    const name = url.startsWith(`${BASE}data/`)
      ? url.slice(`${BASE}data/`.length)
      : url
    requests.push(name)
    const entry = files.get(name)
    if (down || entry === 'down') throw new TypeError('Failed to fetch')
    if (entry === undefined || entry === 404)
      return new Response('<!doctype html>404', { status: 404 })
    return new Response(new Uint8Array(entry))
  }) as typeof globalThis.fetch
  return {
    files,
    requests,
    fetch,
    setDown(value: boolean) {
      down = value
    },
  }
}

/** Seals files the way scripts/seal.mjs does and returns the manifest and paths. */
async function publish(
  site: ReturnType<typeof fakeSite>,
  contents: Record<string, unknown>,
  opts: { passphrase?: string; salt?: Uint8Array; generatedAt?: string } = {},
) {
  const salt = opts.salt ?? crypto.getRandomValues(new Uint8Array(16))
  const key = await deriveKey(opts.passphrase ?? PASS, salt, ROUNDS)
  const files: Record<string, string> = {}
  for (const [name, value] of Object.entries(contents)) {
    const { path, bytes } = await sealFile(key, name, JSON.stringify(value))
    site.files.set(path, bytes)
    files[name] = path
  }
  const manifest = {
    schemaVersion: 1,
    generatedAt: opts.generatedAt ?? '2026-12-24T11:47:00.000Z',
    salt: btoa(String.fromCharCode(...salt)),
    iterations: ROUNDS,
    files,
  }
  site.files.set(
    'manifest.json',
    new TextEncoder().encode(JSON.stringify(manifest)),
  )
  return { salt, files, manifest }
}

function memoryStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    clear: () => map.clear(),
    getItem: (k) => map.get(k) ?? null,
    key: (i) => [...map.keys()][i] ?? null,
    removeItem: (k) => void map.delete(k),
    setItem: (k, v) => void map.set(k, v),
  }
}

const later = { ...latest, scanned: 4 }

let site: ReturnType<typeof fakeSite>
let storage: Storage
let client: DataClient

beforeEach(async () => {
  await resetDb()
  site = fakeSite()
  storage = memoryStorage()
  client = createDataClient({ fetch: site.fetch, base: BASE, storage })
})

describe('unlock', () => {
  test('a wrong passphrase stores no key, the right one opens the data', async () => {
    await publish(site, { latest, probe })
    expect(await client.unlock('wrong-passphrase-here')).toBe('wrong')
    expect(await db.table('keys').count()).toBe(0)
    expect(await client.access()).toBe('no_key')

    expect(await client.unlock(PASS)).toBe('ok')
    const result = await client.latest()
    expect(result.status).toBe('ready')
    if (result.status !== 'ready') return
    expect(result.value.rows[0]!.symbol).toBe('ALFA')
    expect(result.saved).toBe(false)
    expect(result.generatedAt).toBe('2026-12-24T11:47:00.000Z')
  })

  test('tries the probe when there is no latest', async () => {
    await publish(site, { probe })
    expect(await client.unlock(PASS)).toBe('ok')
    const result = await client.probe()
    expect(result.status === 'ready' && result.value.rows.length).toBe(2)
  })

  test('no manifest means no data, and a dead network means offline', async () => {
    expect(await client.unlock(PASS)).toBe('no_data')
    site.setDown(true)
    expect(await client.unlock(PASS)).toBe('offline')
  })
})

describe('Review Focus 2: the site was updated while the app was open', () => {
  test('a vanished path makes it fetch the manifest again and retry once', async () => {
    const first = await publish(site, { latest })
    await client.unlock(PASS)
    expect((await client.latest()).status).toBe('ready')
    const P1 = first.files.latest!

    // The next night publishes, under the same salt.
    const second = await publish(
      site,
      { latest: later },
      { salt: first.salt, generatedAt: '2026-12-28T11:47:00.000Z' },
    )
    site.files.set(P1, 404)
    const P2 = second.files.latest!
    site.requests.length = 0

    const result = await client.latest()
    expect(result).toMatchObject({
      status: 'ready',
      saved: false,
      generatedAt: '2026-12-28T11:47:00.000Z',
    })
    expect(result.status === 'ready' && result.value.scanned).toBe(4)
    expect(site.requests).toEqual([P1, 'manifest.json', P2])
  })

  test('a broken update falls back to the saved copy', async () => {
    const first = await publish(site, { latest })
    await client.unlock(PASS)
    expect((await client.latest()).status).toBe('ready')
    const P1 = first.files.latest!
    const bytes = site.files.get(P1)!

    const second = await publish(
      site,
      { latest: later },
      { salt: first.salt, generatedAt: '2026-12-28T11:47:00.000Z' },
    )
    const P2 = second.files.latest!
    site.files.set(P2, 404)
    site.files.set(P1, bytes)
    expect(await client.refresh()).toBe(true)
    site.requests.length = 0

    const result = await client.latest()
    expect(result).toMatchObject({
      status: 'ready',
      saved: true,
      generatedAt: '2026-12-24T11:47:00.000Z',
    })
    expect(result.status === 'ready' && result.value.scanned).toBe(3)
    expect(site.requests.filter((r) => r === P2)).toHaveLength(2)
  })
})

describe('Review Focus 4: the passphrase was changed on the server', () => {
  test('asks for the new one and keeps trades and settings', async () => {
    await publish(site, { latest })
    await client.unlock(PASS)
    await db.table('trades').put({ id: 't1', symbol: 'ALFA' })
    await db
      .table('settings')
      .put({ key: 'onboarded', value: true, updatedAt: 1 })
    const before = [
      await db.table('trades').toArray(),
      await db.table('settings').toArray(),
    ]

    await publish(site, { latest }, { passphrase: NEW_PASS })
    await client.refresh()
    expect(await client.access()).toBe('passphrase_changed')
    expect(await client.latest()).toEqual({
      status: 'locked',
      reason: 'passphrase_changed',
    })

    expect(await client.unlock(NEW_PASS)).toBe('ok')
    expect((await client.latest()).status).toBe('ready')
    expect([
      await db.table('trades').toArray(),
      await db.table('settings').toArray(),
    ]).toEqual(before)
  })

  test('a fresh start of the app notices the change too', async () => {
    await publish(site, { latest })
    await client.unlock(PASS)
    await publish(site, { latest }, { passphrase: NEW_PASS })
    const restarted = createDataClient({
      fetch: site.fetch,
      base: BASE,
      storage,
    })
    expect(await restarted.access()).toBe('passphrase_changed')
  })
})

describe('offline', () => {
  test('uses a saved path that still answers, and says it is saved', async () => {
    const first = await publish(site, { latest })
    await client.unlock(PASS)
    expect((await client.latest()).status).toBe('ready')

    // The next launch, without a network, but with the service worker's copy.
    site.files.set('manifest.json', 'down')
    const restarted = createDataClient({
      fetch: site.fetch,
      base: BASE,
      storage,
    })
    expect(await restarted.access()).toBe('open')
    const result = await restarted.latest()
    expect(result).toMatchObject({ status: 'ready', saved: true })
    expect(site.files.get(first.files.latest!)).toBeInstanceOf(Uint8Array)
  })

  test('with nothing saved it is offline', async () => {
    await publish(site, { latest })
    await client.unlock(PASS)
    storage.removeItem('par.dataPaths')
    site.setDown(true)
    const restarted = createDataClient({
      fetch: site.fetch,
      base: BASE,
      storage,
    })
    expect(await restarted.latest()).toEqual({ status: 'offline' })
  })
})

describe('bad files', () => {
  test('a file of the wrong form asks for an update, an unknown name is missing', async () => {
    await publish(site, { latest: { markets: latest.markets }, probe })
    await client.unlock(PASS)
    expect(await client.latest()).toEqual({
      status: 'error',
      message: 'The data has an unexpected form. Update the app.',
    })
    expect(await client.companies()).toEqual({ status: 'missing' })
  })

  test('a changed byte gives an error, never a value', async () => {
    const { files } = await publish(site, { latest, probe })
    await client.unlock(PASS)
    const bytes = new Uint8Array(site.files.get(files.latest!) as Uint8Array)
    bytes[20] = bytes[20]! ^ 1
    site.files.set(files.latest!, bytes)
    const result = await client.latest()
    expect(result.status).toBe('error')
  })
})

test('lock removes the key and the saved paths, and keeps trades', async () => {
  await publish(site, { latest })
  await client.unlock(PASS)
  await client.latest()
  await db.table('trades').put({ id: 't1', symbol: 'ALFA' })
  expect(storage.getItem('par.dataPaths')).not.toBeNull()

  await client.lock()
  expect(await client.access()).toBe('no_key')
  expect(storage.getItem('par.dataPaths')).toBeNull()
  expect(await client.latest()).toEqual({ status: 'locked', reason: 'no_key' })
  expect(await db.table('trades').count()).toBe(1)
})

test('lists the months of the record', async () => {
  await publish(site, {
    latest,
    'record-2026-12': { plans: [], days: [] },
    'record-2026-11': { plans: [], days: [] },
  })
  await client.unlock(PASS)
  expect(await client.recordMonths()).toEqual(['2026-11', '2026-12'])
  expect((await client.record('2026-12')).status).toBe('ready')
  expect(await client.record('2026-10')).toEqual({ status: 'missing' })
})
