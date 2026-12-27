// Opens the encrypted data files on the device. The format is that of
// scripts/lib/crypto.mjs, pinned by fixtures/crypto/known.json: a 12-byte IV,
// then AES-256-GCM over gzip of the JSON, with the file's name as additional
// data, so one file cannot be swapped for another.
import type { DataFileName } from '../../domain/contract.ts'

const IV_BYTES = 12

/** The same text on every device, whatever the keyboard added. */
const normalise = (passphrase: string) => passphrase.normalize('NFC').trim()

/** The key from a passphrase. It cannot be read back out, only used. */
export async function deriveKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(normalise(passphrase)),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: new Uint8Array(salt), iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  )
}

async function gunzip(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const stream = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).text()
}

/** The JSON inside a file. Throws for a wrong key, a wrong name or a changed byte. */
export async function openFile(
  key: CryptoKey,
  name: DataFileName,
  bytes: Uint8Array,
): Promise<unknown> {
  const copy = new Uint8Array(bytes)
  const plain = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: copy.subarray(0, IV_BYTES),
      additionalData: new TextEncoder().encode(`above-par:v1:${name}`),
    },
    key,
    copy.subarray(IV_BYTES),
  )
  return JSON.parse(await gunzip(new Uint8Array(plain)))
}
