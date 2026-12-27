// Checks the readable data files in a folder against the contract the app
// uses, and also reports fields the app does not know, which it would ignore.
// Run as: node scripts/check-data.ts <folder>. Prints names and problems only,
// never the data.
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { schemaFor } from '../src/domain/contract.ts'

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Paths, such as `rows.0.colour`, that are in the input but not in what was parsed. */
function unknownFields(input: unknown, parsed: unknown, path = ''): string[] {
  const at = (key: string | number) => (path ? `${path}.${key}` : String(key))
  if (Array.isArray(input) && Array.isArray(parsed)) {
    return input.flatMap((item, i) => unknownFields(item, parsed[i], at(i)))
  }
  if (isObject(input) && isObject(parsed)) {
    return Object.keys(input).flatMap((key) =>
      key in parsed
        ? unknownFields(input[key], parsed[key], at(key))
        : [at(key)],
    )
  }
  return []
}

/** One line per problem, in file order. Empty when every file fits. */
export async function checkFolder(dir: string): Promise<string[]> {
  const names = (await readdir(dir)).filter((n) => n.endsWith('.json')).sort()
  if (names.length === 0) return ['no data files']
  const problems: string[] = []
  for (const file of names) {
    const schema = schemaFor(file.slice(0, -'.json'.length))
    if (!schema) {
      problems.push(`${file}: unknown data file`)
      continue
    }
    let json: unknown
    try {
      json = JSON.parse(await readFile(join(dir, file), 'utf8'))
    } catch {
      problems.push(`${file}: not JSON`)
      continue
    }
    const result = schema.safeParse(json)
    if (!result.success) {
      for (const issue of result.error.issues) {
        const where = issue.path.length ? `${issue.path.join('.')}: ` : ''
        problems.push(`${file}: ${where}${issue.message}`)
      }
      continue
    }
    for (const field of unknownFields(json, result.data)) {
      problems.push(`${file}: unknown field ${field}`)
    }
  }
  return problems
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const dir = process.argv[2]
  if (!dir) {
    console.error('Usage: node scripts/check-data.ts <folder>')
    process.exit(2)
  }
  const problems = await checkFolder(dir)
  if (problems.length > 0) {
    for (const line of problems) console.error(line)
    process.exit(1)
  }
  const count = (await readdir(dir)).filter((n) => n.endsWith('.json')).length
  console.log(`${count} files fit the contract`)
}
