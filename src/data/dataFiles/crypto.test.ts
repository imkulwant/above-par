import { expect, test } from 'vitest'
import known from '../../../fixtures/crypto/known.json'
import { deriveKey, openFile } from './crypto'

const fromBase64 = (text: string) =>
  Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

test('opens the known file of the scripts', async () => {
  const key = await deriveKey(
    known.passphrase,
    fromBase64(known.salt),
    known.iterations,
  )
  expect(key.extractable).toBe(false)
  expect(await openFile(key, 'latest', fromBase64(known.bytes))).toEqual({
    ok: true,
  })
  await expect(
    openFile(key, 'prices', fromBase64(known.bytes)),
  ).rejects.toThrow()
}, 30_000)

test('the passphrase is normalised as the scripts do', async () => {
  const key = await deriveKey(
    `  ${known.passphrase}\n`,
    fromBase64(known.salt),
    known.iterations,
  )
  expect(await openFile(key, 'latest', fromBase64(known.bytes))).toEqual({
    ok: true,
  })
}, 30_000)
