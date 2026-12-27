// The format of the encrypted data files, shared by seal.mjs and unseal.mjs.
// The app opens the same bytes in src/data/dataFiles/crypto.ts, and
// fixtures/crypto/known.json pins the format for both.
//
// Bytes: a 12-byte IV, then AES-256-GCM ciphertext with its 16-byte tag, over
// gzip of the UTF-8 JSON. The additional data names the file, so one file
// cannot be swapped for another. Key: PBKDF2-SHA-256 of the passphrase.
import { createHash, webcrypto } from 'node:crypto'
import { gunzipSync, gzipSync } from 'node:zlib'

const { subtle } = webcrypto

export const ITERATIONS = 600_000
export const SALT_BYTES = 16
export const MIN_PASSPHRASE = 16
const IV_BYTES = 12

/** Names a data file may have: the fixed ones and one per month of the record. */
export const NAME =
  /^(latest|prices|companies|probe|record-\d{4}-(0[1-9]|1[0-2]))$/
/** `<name>.<16 hex digits>.bin` */
export const BIN = /^([a-z0-9-]+)\.[0-9a-f]{16}\.bin$/

/** The same text on every device, whatever the keyboard added. */
export const normalise = (passphrase) => passphrase.normalize('NFC').trim()

export async function deriveKey(passphrase, salt, iterations) {
  const base = await subtle.importKey(
    'raw',
    new TextEncoder().encode(normalise(passphrase)),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

const additionalData = (name) =>
  new TextEncoder().encode(`above-par:v1:${name}`)

/** Encrypts one file. The path carries a hash of the bytes, so caches never mix versions. */
export async function sealFile(key, name, json) {
  const iv = webcrypto.getRandomValues(new Uint8Array(IV_BYTES))
  const cipher = await subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: additionalData(name) },
    key,
    gzipSync(Buffer.from(json, 'utf8')),
  )
  const bytes = new Uint8Array(IV_BYTES + cipher.byteLength)
  bytes.set(iv)
  bytes.set(new Uint8Array(cipher), IV_BYTES)
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 16)
  return { path: `${name}.${hash}.bin`, bytes }
}

/** Decrypts one file. Throws for a wrong key, a wrong name or a changed byte. */
export async function openFile(key, name, bytes) {
  const plain = await subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: bytes.subarray(0, IV_BYTES),
      additionalData: additionalData(name),
    },
    key,
    bytes.subarray(IV_BYTES),
  )
  return gunzipSync(Buffer.from(plain)).toString('utf8')
}
