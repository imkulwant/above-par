// Copies the encrypted files of `.data/` into `dist/data/`, so the e2e tests
// meet the data the way the site serves it. CI uses the `data` branch instead.
import { cp, stat } from 'node:fs/promises'

const from = new URL('../.data/', import.meta.url)
const to = new URL('../dist/data/', import.meta.url)

try {
  await stat(new URL('manifest.json', from))
} catch {
  console.error('Run npm run example first.')
  process.exit(1)
}
await cp(from, to, { recursive: true, filter: (src) => !src.includes('/.git') })
console.log('Copied .data to dist/data')
