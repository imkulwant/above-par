// Encrypts the readable data files of one folder into another, for publishing.
// Run as: node scripts/seal.mjs <rawDir> <outDir> [--new-passphrase]
// with the passphrase in ABOVE_PAR_PASSPHRASE. Prints names and sizes only.
//
// The salt is made once and kept, because each device keeps only the derived
// key: a new salt means a new passphrase entry on every device. It changes
// only with --new-passphrase. A file whose content did not change keeps its
// encrypted bytes and its path, so a second run of the day changes nothing.
import { randomBytes } from 'node:crypto'
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  BIN,
  ITERATIONS,
  MIN_PASSPHRASE,
  NAME,
  SALT_BYTES,
  deriveKey,
  normalise,
  openFile,
  sealFile,
} from './lib/crypto.mjs'

const WRONG =
  'The passphrase does not open the published files. Use --new-passphrase to change it.'

async function readManifest(outDir) {
  try {
    return JSON.parse(await readFile(join(outDir, 'manifest.json'), 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

/** The readable files to publish: name to compact JSON. */
async function readInput(rawDir) {
  const input = new Map()
  for (const file of (await readdir(rawDir)).sort()) {
    if (!file.endsWith('.json')) continue
    const name = file.slice(0, -'.json'.length)
    if (!NAME.test(name)) throw new Error(`Unknown data file: ${file}`)
    const text = await readFile(join(rawDir, file), 'utf8')
    input.set(name, JSON.stringify(JSON.parse(text)))
  }
  return input
}

async function tryOpen(key, outDir, name, path) {
  try {
    return await openFile(key, name, await readFile(join(outDir, path)))
  } catch {
    return null
  }
}

export async function sealFolder({
  rawDir,
  outDir,
  passphrase,
  newPassphrase = false,
  now = new Date(),
}) {
  if (normalise(passphrase ?? '').length < MIN_PASSPHRASE)
    throw new Error(
      `The passphrase needs at least ${MIN_PASSPHRASE} characters.`,
    )
  const input = await readInput(rawDir)
  const old = await readManifest(outDir)
  const published = old?.files ?? {}

  for (const name of Object.keys(published)) {
    if (name.startsWith('record-') && !input.has(name))
      throw new Error(
        `${name} is published but missing here. Run unseal first.`,
      )
  }

  const fresh = newPassphrase || !old
  const salt = fresh ? randomBytes(SALT_BYTES) : Buffer.from(old.salt, 'base64')
  const iterations = fresh ? ITERATIONS : old.iterations
  const key = await deriveKey(passphrase, salt, iterations)

  // Every published file must open with this passphrase, or nothing is written.
  const current = new Map()
  if (!fresh) {
    for (const [name, path] of Object.entries(published)) {
      const json = await tryOpen(key, outDir, name, path)
      if (json === null) throw new Error(WRONG)
      current.set(name, json)
    }
  }

  const files = {}
  const changed = []
  const written = []
  for (const [name, json] of input) {
    if (current.get(name) === json) {
      files[name] = published[name]
      continue
    }
    const { path, bytes } = await sealFile(key, name, json)
    await mkdir(outDir, { recursive: true })
    await writeFile(join(outDir, path), bytes)
    files[name] = path
    changed.push(name)
    written.push(`${path} ${bytes.length} bytes`)
  }
  for (const name of Object.keys(published)) {
    if (!input.has(name)) changed.push(name)
  }
  if (changed.length === 0) return { changed: [] }

  const manifest = {
    schemaVersion: 1,
    generatedAt: now.toISOString(),
    salt: salt.toString('base64'),
    iterations,
    files: Object.fromEntries(
      Object.entries(files).sort(([a], [b]) => a.localeCompare(b)),
    ),
  }
  const temporary = join(outDir, 'manifest.json.tmp')
  await writeFile(temporary, `${JSON.stringify(manifest, null, 2)}\n`)
  await rename(temporary, join(outDir, 'manifest.json'))

  // Old files go last, so a reader always finds what the manifest names.
  const keep = new Set(Object.values(files))
  for (const file of await readdir(outDir)) {
    if (BIN.test(file) && !keep.has(file)) await rm(join(outDir, file))
  }
  for (const line of written) console.log(`sealed ${line}`)
  return { changed }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [rawDir, outDir] = process.argv
    .slice(2)
    .filter((a) => !a.startsWith('--'))
  if (!rawDir || !outDir) {
    console.error(
      'Usage: node scripts/seal.mjs <rawDir> <outDir> [--new-passphrase]',
    )
    process.exit(2)
  }
  const passphrase = process.env.ABOVE_PAR_PASSPHRASE
  if (!passphrase) {
    console.error('Set ABOVE_PAR_PASSPHRASE first.')
    process.exit(2)
  }
  try {
    const { changed } = await sealFolder({
      rawDir,
      outDir,
      passphrase,
      newPassphrase: process.argv.includes('--new-passphrase'),
    })
    console.log(
      changed.length ? `changed: ${changed.join(', ')}` : 'nothing changed',
    )
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}
