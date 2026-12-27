// Decrypts the published data files back into readable JSON, so the nightly
// job can extend the record. Run as: node scripts/unseal.mjs <dataDir> <rawDir>
// with the passphrase in ABOVE_PAR_PASSPHRASE. Prints names only.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { deriveKey, openFile } from './lib/crypto.mjs'

export async function unsealFolder({ dataDir, rawDir, passphrase }) {
  let manifest
  try {
    manifest = JSON.parse(
      await readFile(join(dataDir, 'manifest.json'), 'utf8'),
    )
  } catch (error) {
    if (error.code === 'ENOENT') return { files: [] }
    throw error
  }
  const key = await deriveKey(
    passphrase,
    Buffer.from(manifest.salt, 'base64'),
    manifest.iterations,
  )
  await mkdir(rawDir, { recursive: true })
  const files = []
  for (const [name, path] of Object.entries(manifest.files)) {
    let json
    try {
      json = await openFile(key, name, await readFile(join(dataDir, path)))
    } catch {
      throw new Error(`${name} does not open with this passphrase.`)
    }
    await writeFile(join(rawDir, `${name}.json`), `${json}\n`)
    files.push(name)
  }
  return { files }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [dataDir, rawDir] = process.argv.slice(2)
  if (!dataDir || !rawDir) {
    console.error('Usage: node scripts/unseal.mjs <dataDir> <rawDir>')
    process.exit(2)
  }
  const passphrase = process.env.ABOVE_PAR_PASSPHRASE
  if (!passphrase) {
    console.error('Set ABOVE_PAR_PASSPHRASE first.')
    process.exit(2)
  }
  try {
    const { files } = await unsealFolder({ dataDir, rawDir, passphrase })
    console.log(
      files.length ? `unsealed: ${files.join(', ')}` : 'nothing published yet',
    )
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}
