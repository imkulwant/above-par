import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { checkFolder, MAX_PRICES_GZIP, sizeOf } from './check-data.ts'

let dir: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'check-data-'))
  await cp('fixtures/contract', dir, { recursive: true })
})

afterEach(() => rm(dir, { recursive: true, force: true }))

test('the example files fit the contract', async () => {
  expect(await checkFolder(dir)).toEqual([])
})

test('reports an unknown field', async () => {
  const file = join(dir, 'latest.json')
  const json = JSON.parse(await readFile(file, 'utf8'))
  json.rows[0].colour = 'blue'
  await writeFile(file, JSON.stringify(json))
  expect(await checkFolder(dir)).toEqual([
    'latest.json: unknown field rows.0.colour',
  ])
})

test('reports a file that does not fit, one that is not JSON, and an unknown name', async () => {
  const file = join(dir, 'probe.json')
  const json = JSON.parse(await readFile(file, 'utf8'))
  json.signalDate = '2026-02-30'
  await writeFile(file, JSON.stringify(json))
  await writeFile(join(dir, 'prices.json'), 'nope')
  await writeFile(join(dir, 'notes.json'), '{}')
  expect(await checkFolder(dir)).toEqual([
    'notes.json: unknown data file',
    'prices.json: not JSON',
    'probe.json: signalDate: Not a date (YYYY-MM-DD)',
  ])
})

test('an empty folder is a problem', async () => {
  const empty = await mkdtemp(join(tmpdir(), 'check-data-empty-'))
  expect(await checkFolder(empty)).toEqual(['no data files'])
  await rm(empty, { recursive: true })
})

test('prices may not be larger than 2.5 MB compressed', () => {
  const noise = new Uint8Array(MAX_PRICES_GZIP + 1000)
  let x = 7
  for (let i = 0; i < noise.length; i++) {
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    noise[i] = x & 255
  }
  expect(sizeOf('prices', noise).problem).toMatch(/above 2\.5 MB/)
  expect(sizeOf('latest', noise).problem).toBeUndefined()
  expect(sizeOf('prices', new Uint8Array(1000)).problem).toBeUndefined()
})
