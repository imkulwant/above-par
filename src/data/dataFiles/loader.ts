// Fetching the manifest and the encrypted files, and remembering which path
// of each file last opened, so it can be shown when the newest cannot be
// fetched. No keys here: client.ts decides what the bytes mean.
import {
  ManifestSchema,
  type DataFileName,
  type Manifest,
} from '../../domain/contract.ts'

export const SAVED_PATHS_KEY = 'par.dataPaths'

export type ManifestOutcome = Manifest | 'missing' | 'offline'
export type FileOutcome =
  { kind: 'ok'; bytes: Uint8Array } | { kind: 'missing' } | { kind: 'offline' }

export interface SavedPath {
  path: string
  generatedAt: string
}

/** The part of `localStorage` the loader uses. */
export type PathStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export interface LoaderEnv {
  fetch: typeof fetch
  /** The site's base, such as `/above-par/`. */
  base: string
  storage: PathStorage
}

export function createLoader({ fetch, base, storage }: LoaderEnv) {
  const url = (path: string) => `${base}data/${path}`

  function readSaved(): Record<string, SavedPath> {
    try {
      const value: unknown = JSON.parse(
        storage.getItem(SAVED_PATHS_KEY) ?? '{}',
      )
      return typeof value === 'object' && value !== null
        ? (value as Record<string, SavedPath>)
        : {}
    } catch {
      return {}
    }
  }

  function writeSaved(paths: Record<string, SavedPath>) {
    try {
      storage.setItem(SAVED_PATHS_KEY, JSON.stringify(paths))
    } catch {
      // Without storage the app still works, only not offline.
    }
  }

  return {
    /** Never cached by the browser: GitHub Pages lets it keep a file for 10 minutes. */
    async manifest(): Promise<ManifestOutcome> {
      let response: Response
      try {
        response = await fetch(url('manifest.json'), { cache: 'no-cache' })
      } catch {
        return 'offline'
      }
      // Pages answers a missing file with an HTML page, so check the status.
      if (!response.ok) return 'missing'
      try {
        const parsed = ManifestSchema.safeParse(await response.json())
        return parsed.success ? parsed.data : 'missing'
      } catch {
        return 'missing'
      }
    },

    async file(path: string): Promise<FileOutcome> {
      let response: Response
      try {
        response = await fetch(url(path))
      } catch {
        return { kind: 'offline' }
      }
      if (!response.ok) return { kind: 'missing' }
      try {
        return {
          kind: 'ok',
          bytes: new Uint8Array(await response.arrayBuffer()),
        }
      } catch {
        return { kind: 'offline' }
      }
    },

    saved(name: DataFileName): SavedPath | null {
      const entry = readSaved()[name]
      return entry && typeof entry.path === 'string' ? entry : null
    },

    savedNames(): string[] {
      return Object.keys(readSaved())
    },

    save(name: DataFileName, entry: SavedPath): void {
      writeSaved({ ...readSaved(), [name]: entry })
    },

    clearSaved(): void {
      try {
        storage.removeItem(SAVED_PATHS_KEY)
      } catch {
        // As above.
      }
    },
  }
}
