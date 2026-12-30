import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import known from '../fixtures/crypto/known.json' with { type: 'json' }
import { deriveKey, openFile } from './lib/crypto.mjs'
import { sealFolder } from './seal.mjs'
import { unsealFolder } from './unseal.mjs'

// Every derivation runs 600,000 rounds, so these tests take a few seconds.
const SLOW = 60_000
const PASS = 'a-test-passphrase-of-some-length'
const OTHER = 'another-test-passphrase-entirely'
const NOW = new Date('2026-12-24T11:47:00.000Z')

test('opens a known file, and only under its own name', async () => {
  const bytes = Buffer.from(known.bytes, 'base64')
  const key = await deriveKey(
    known.passphrase,
    Buffer.from(known.salt, 'base64'),
    known.iterations,
  )
  expect(await openFile(key, 'latest', bytes)).toBe('{"ok":true}')
  await expect(openFile(key, 'prices', bytes)).rejects.toThrow()
})

describe('sealFolder and unsealFolder', () => {
  let raw: string
  let out: string

  const manifest = async () =>
    JSON.parse(await readFile(join(out, 'manifest.json'), 'utf8')) as {
      salt: string
      iterations: number
      files: Record<string, string>
    }
  const seal = (extra: { passphrase?: string; newPassphrase?: boolean } = {}) =>
    sealFolder({
      rawDir: raw,
      outDir: out,
      passphrase: PASS,
      now: NOW,
      ...extra,
    })

  beforeEach(async () => {
    raw = await mkdtemp(join(tmpdir(), 'seal-raw-'))
    out = await mkdtemp(join(tmpdir(), 'seal-out-'))
    await cp('fixtures/contract', raw, { recursive: true })
  })

  afterEach(async () => {
    await rm(raw, { recursive: true, force: true })
    await rm(out, { recursive: true, force: true })
  })

  test(
    'writes a manifest and one hashed file per name, with a 16-byte salt',
    async () => {
      const { changed } = await seal()
      expect(changed.sort()).toEqual([
        'companies',
        'latest',
        'prices',
        'record-2026-12',
        'record-2027-01',
      ])
      const names = (await readdir(out)).sort()
      expect(names).toContain('manifest.json')
      for (const name of names.filter((n) => n !== 'manifest.json')) {
        expect(name).toMatch(/^[a-z0-9-]+\.[0-9a-f]{16}\.bin$/)
      }
      expect(names).toHaveLength(6)
      const m = await manifest()
      expect(Buffer.from(m.salt, 'base64')).toHaveLength(16)
      expect(m.iterations).toBe(600_000)
    },
    SLOW,
  )

  test(
    'sealing the same input again changes nothing',
    async () => {
      await seal()
      const before = await readFile(join(out, 'manifest.json'))
      expect(await seal({})).toEqual({ changed: [] })
      expect(await readFile(join(out, 'manifest.json'))).toEqual(before)
    },
    SLOW,
  )

  test(
    'a changed file gets a new path, and the old one is deleted',
    async () => {
      await seal()
      const before = await manifest()
      const file = join(raw, 'prices.json')
      const json = JSON.parse(await readFile(file, 'utf8'))
      json.rows.pop()
      await writeFile(file, JSON.stringify(json))

      expect(await seal()).toEqual({ changed: ['prices'] })
      const after = await manifest()
      expect(after.salt).toBe(before.salt)
      expect(after.files.prices).not.toBe(before.files.prices)
      for (const name of [
        'latest',
        'companies',
        'record-2026-12',
        'record-2027-01',
      ]) {
        expect(after.files[name]).toBe(before.files[name])
      }
      expect(await readdir(out)).not.toContain(before.files.prices)
      // The manifest and five files.
      expect(await readdir(out)).toHaveLength(6)
    },
    SLOW,
  )

  test(
    'a wrong passphrase is refused and changes nothing',
    async () => {
      await seal()
      const files = (await readdir(out)).sort()
      const before = await readFile(join(out, 'manifest.json'))
      await expect(seal({ passphrase: OTHER })).rejects.toThrow(
        'The passphrase does not open the published files. Use --new-passphrase to change it.',
      )
      expect((await readdir(out)).sort()).toEqual(files)
      expect(await readFile(join(out, 'manifest.json'))).toEqual(before)
    },
    SLOW,
  )

  test(
    'a new passphrase gives a new salt and new paths',
    async () => {
      await seal()
      const before = await manifest()
      await seal({ passphrase: OTHER, newPassphrase: true })
      const after = await manifest()
      expect(after.salt).not.toBe(before.salt)
      for (const name of Object.keys(before.files)) {
        expect(after.files[name]).not.toBe(before.files[name])
      }
      // The manifest and five files.
      expect(await readdir(out)).toHaveLength(6)
      await expect(seal()).rejects.toThrow('does not open the published files')
    },
    SLOW,
  )

  test(
    'a published month of the record may not go missing, other files may',
    async () => {
      await writeFile(join(raw, 'probe.json'), '{}')
      await seal()
      await rm(join(raw, 'record-2026-12.json'))
      await expect(seal()).rejects.toThrow(
        'record-2026-12 is published but missing here. Run unseal first.',
      )
      await cp(
        'fixtures/contract/record-2026-12.json',
        join(raw, 'record-2026-12.json'),
      )
      await rm(join(raw, 'probe.json'))
      expect(await seal()).toEqual({ changed: ['probe'] })
      const m = await manifest()
      expect(m.files).not.toHaveProperty('probe')
      // The manifest and five files.
      expect(await readdir(out)).toHaveLength(6)
    },
    SLOW,
  )

  test('refuses an unknown file and a short passphrase', async () => {
    await writeFile(join(raw, 'notes.json'), '{}')
    await expect(seal()).rejects.toThrow('Unknown data file: notes.json')
    await rm(join(raw, 'notes.json'))
    await expect(seal({ passphrase: 'too-short' })).rejects.toThrow(
      'The passphrase needs at least 16 characters.',
    )
    expect(await readdir(out)).toEqual([])
  })

  test(
    'unsealing gives back the same JSON for every file',
    async () => {
      await seal()
      const back = await mkdtemp(join(tmpdir(), 'seal-back-'))
      const { files } = await unsealFolder({
        dataDir: out,
        rawDir: back,
        passphrase: PASS,
      })
      expect(files.sort()).toEqual([
        'companies',
        'latest',
        'prices',
        'record-2026-12',
        'record-2027-01',
      ])
      for (const name of files) {
        const original = JSON.parse(
          await readFile(join(raw, `${name}.json`), 'utf8'),
        )
        const copy = JSON.parse(
          await readFile(join(back, `${name}.json`), 'utf8'),
        )
        expect(copy, name).toEqual(original)
      }
      await rm(back, { recursive: true })
    },
    SLOW,
  )

  test('unsealing a folder without a manifest gives nothing', async () => {
    const back = await mkdtemp(join(tmpdir(), 'seal-back-'))
    expect(
      await unsealFolder({ dataDir: out, rawDir: back, passphrase: PASS }),
    ).toEqual({
      files: [],
    })
    await rm(back, { recursive: true })
  })

  test(
    'the passphrase is normalised the same way on both sides',
    async () => {
      await seal({ passphrase: `  ${PASS}\n` })
      expect(await seal()).toEqual({ changed: [] })
    },
    SLOW,
  )
})
