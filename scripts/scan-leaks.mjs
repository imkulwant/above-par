// Fails when a folder that is about to be published holds readable data: list
// data must reach the site only encrypted.
// Run as: node scripts/scan-leaks.mjs <folder> [--symbols <folder with readable JSON>]
// A folder with manifest.json at its root is treated as the site's data/.
// Prints file names and the kind of problem, never the data itself.
import { readdir, readFile, stat } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

const BIN = /^data\/[a-z0-9-]+\.[0-9a-f]{16}\.bin$/
const MANIFEST_FIELDS = new Set([
  'schemaVersion',
  'generatedAt',
  'salt',
  'iterations',
  'files',
])
const TEXT = /\.(html|js|mjs|css|json|webmanifest|svg|txt|map|xml|md)$/
const READABLE = /"(symbol|signalDate|nseClose|avgR|timeQ)"\s*:\s*[^\s,}\]]/

const isGit = (path) => path.split('/').includes('.git')

function checkData(path, bytes) {
  if (path === 'data/manifest.json') {
    let manifest
    try {
      manifest = JSON.parse(new TextDecoder().decode(bytes))
    } catch {
      return [`${path}: not JSON`]
    }
    return Object.keys(manifest)
      .filter((key) => !MANIFEST_FIELDS.has(key))
      .map((key) => `${path}: unexpected field ${key}`)
  }
  if (!BIN.test(path))
    return [`${path}: only the manifest and encrypted files belong here`]
  const starts = (...prefix) => prefix.every((b, i) => bytes[i] === b)
  // `{` is readable JSON, and 1f 8b is gzip without encryption.
  if (starts(0x7b) || starts(0x1f, 0x8b)) return [`${path}: not encrypted`]
  return []
}

function checkText(path, bytes, symbols) {
  if (!TEXT.test(path)) return []
  const text = new TextDecoder().decode(bytes)
  const problems = []
  if (READABLE.test(text)) problems.push(`${path}: readable data`)
  let found = 0
  for (const symbol of symbols) {
    if (text.includes(`"${symbol}"`) && ++found >= 2) {
      problems.push(`${path}: a list of stocks`)
      break
    }
  }
  return problems
}

/** One line per problem. `path` is relative to the site root, with forward slashes. */
export function findLeaks(files, symbols) {
  const listed = [...new Set(symbols)].filter(
    (s) => /^[A-Z0-9&-]{3,}$/.test(s) && /[A-Z]{3}/.test(s),
  )
  return files
    .filter((file) => !isGit(file.path))
    .flatMap((file) =>
      file.path.startsWith('data/')
        ? checkData(file.path, file.bytes)
        : checkText(file.path, file.bytes, listed),
    )
}

async function walk(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name === '.git') continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...(await walk(full)))
    else if (entry.isFile()) out.push(full)
  }
  return out
}

/** Every `symbol` value in the readable JSON files of a folder. */
async function readSymbols(dir) {
  const symbols = new Set()
  const visit = (value) => {
    if (Array.isArray(value)) value.forEach(visit)
    else if (value && typeof value === 'object') {
      for (const [key, inner] of Object.entries(value)) {
        if (key === 'symbol' && typeof inner === 'string') symbols.add(inner)
        else visit(inner)
      }
    }
  }
  for (const file of await walk(dir)) {
    if (file.endsWith('.json')) visit(JSON.parse(await readFile(file, 'utf8')))
  }
  return [...symbols]
}

export async function scanFolder(dir, symbolsDir) {
  const isData = await stat(join(dir, 'manifest.json')).then(
    () => true,
    () => false,
  )
  const files = []
  for (const full of await walk(dir)) {
    const path = relative(dir, full).split(sep).join('/')
    files.push({
      path: isData ? `data/${path}` : path,
      bytes: await readFile(full),
    })
  }
  return findLeaks(files, symbolsDir ? await readSymbols(symbolsDir) : [])
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2)
  const at = args.indexOf('--symbols')
  const symbolsDir = at >= 0 ? args[at + 1] : undefined
  const dir = args.find(
    (a, i) => !a.startsWith('--') && (at < 0 || i !== at + 1),
  )
  if (!dir || (at >= 0 && !symbolsDir)) {
    console.error(
      'Usage: node scripts/scan-leaks.mjs <folder> [--symbols <folder>]',
    )
    process.exit(2)
  }
  const problems = await scanFolder(dir, symbolsDir)
  for (const line of problems) console.error(line)
  if (problems.length > 0) process.exit(1)
  console.log(`No readable data in ${dir}`)
}
