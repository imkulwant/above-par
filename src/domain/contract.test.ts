import { expect, test } from 'vitest'
import companies from '../../fixtures/contract/companies.json'
import latest from '../../fixtures/contract/latest.json'
import prices from '../../fixtures/contract/prices.json'
import probe from '../../fixtures/contract/probe.json'
import record from '../../fixtures/contract/record-2026-12.json'
import {
  LatestSchema,
  ManifestSchema,
  PricesSchema,
  ProbeSchema,
  RecordSchema,
  schemaFor,
} from './contract.ts'

const files = { latest, prices, companies, 'record-2026-12': record, probe }

test.each(Object.entries(files))('%s fits the contract', (name, json) => {
  expect(schemaFor(name)!.safeParse(json).error).toBeUndefined()
})

type Row = (typeof latest)['rows'][number]
test.each<[string, (row: Row) => void]>([
  [
    'odds that do not add up to 1',
    (row) => {
      row.odds['20'].target += 0.1
    },
  ],
  [
    '10 points in timeQ',
    (row) => {
      row.odds['20'].timeQ.pop()
    },
  ],
  [
    'a price of 0',
    (row) => {
      row.close = 0
    },
  ],
])('refuses %s', (_, breakIt) => {
  const copy = structuredClone(latest)
  breakIt(copy.rows[0]!)
  expect(LatestSchema.safeParse(copy).success).toBe(false)
})

test('refuses a date that does not exist', () => {
  expect(
    ProbeSchema.safeParse({ ...probe, signalDate: '2026-02-30' }).success,
  ).toBe(false)
})

test('an unknown field does not break an installed app', () => {
  expect(LatestSchema.safeParse({ ...latest, later: 1 }).success).toBe(true)
})

test('unknown names have no schema', () =>
  expect(schemaFor('notes')).toBeNull())

test('every month of the record has a schema, and nothing else does', () => {
  expect(schemaFor('record-2027-01')).toBe(RecordSchema)
  expect(schemaFor('record-2027-1')).toBeNull()
  expect(schemaFor('manifest')).toBeNull()
})

test('a plan id must name its entry date, stock and holding time', () => {
  const copy = structuredClone(record)
  copy.plans[0]!.id = 'something-else'
  expect(RecordSchema.safeParse(copy).success).toBe(false)
})

const manifest = {
  schemaVersion: 1,
  generatedAt: '2026-12-24T11:47:00.000Z',
  salt: 'AQEBAQEBAQEBAQEBAQEBAQ==',
  iterations: 600000,
  files: { latest: 'latest.0123456789abcdef.bin' },
}

test('a manifest names each file by its hashed path', () => {
  expect(ManifestSchema.safeParse(manifest).error).toBeUndefined()
  expect(
    ManifestSchema.safeParse({
      ...manifest,
      files: { latest: 'prices.0123456789abcdef.bin' },
    }).success,
  ).toBe(false)
  expect(
    ManifestSchema.safeParse({
      ...manifest,
      files: { notes: 'notes.0123456789abcdef.bin' },
    }).success,
  ).toBe(false)
  expect(
    ManifestSchema.safeParse({ ...manifest, salt: 'c2FsdA==' }).success,
  ).toBe(false)
})

test('latest says whether the result dates were read', () => {
  const without: Record<string, unknown> = structuredClone(latest)
  delete without.resultsChecked
  expect(LatestSchema.safeParse(without).success).toBe(false)
  expect(LatestSchema.safeParse(latest).success).toBe(true)
})

test('a price row may say when its stock left the index', () => {
  const row = structuredClone(prices.rows[0]!)
  expect(PricesSchema.safeParse({ rows: [row] }).success).toBe(true)
  expect(
    PricesSchema.safeParse({ rows: [{ ...row, leftOn: '2026-12-01' }] })
      .success,
  ).toBe(true)
})
