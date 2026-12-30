// Writes the example data every screen test uses: fixtures/contract/latest.json
// and prices.json, and the same four sessions later in fixtures/contract-later/,
// for the trades. Prices and names are invented. Sessions follow the real NSE
// calendar in engine/data/holidays.json.
// Run as: node scripts/make-example.ts
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = new URL('../', import.meta.url)
const SIGNAL = '2027-01-11'
/** Four sessions after SIGNAL: the day Trades sees the example order reach its target. */
const LATER = '2027-01-15'
const PAST = 250
const AHEAD = 65
const HOLDS = ['5', '10', '20', '40', '60'] as const
const TIME_Q = [
  -0.95, -0.62, -0.41, -0.22, -0.05, 0.1, 0.28, 0.47, 0.7, 0.98, 1.45,
]

interface Holidays {
  holidays: string[]
  extraSessions: string[]
  shortSessions: string[]
}

/** Every session from `first` to `last`, as engine/swing/calendar.py counts them. */
function sessionsBetween(
  calendar: Holidays,
  first: string,
  last: string,
): string[] {
  const holidays = new Set([...calendar.holidays, ...calendar.shortSessions])
  const extra = new Set(calendar.extraSessions)
  const out: string[] = []
  for (let ms = Date.parse(`${first}T00:00:00Z`); ; ms += 86_400_000) {
    const day = new Date(ms).toISOString().slice(0, 10)
    if (day > last) return out
    const weekday = new Date(ms).getUTCDay()
    if (extra.has(day) || (weekday > 0 && weekday < 6 && !holidays.has(day)))
      out.push(day)
  }
}

/** A small seeded generator, so every run gives the same bars. */
function random(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const round2 = (x: number) => Math.round(x * 100) / 100
const round3 = (x: number) => Math.round(x * 1000) / 1000
const onTick = (x: number, tick: number) => round2(Math.round(x / tick) * tick)

/** 250 bars from a random walk that ends at `close`, built backwards. */
function bars(seed: number, close: number, tick: number): number[][] {
  const next = random(seed)
  const out: number[][] = []
  let c = close
  for (let i = 0; i < PAST; i++) {
    const o = c * (1 + (next() - 0.5) * 0.03)
    const h = Math.max(o, c) * (1 + next() * 0.012)
    const l = Math.min(o, c) * (1 - next() * 0.012)
    out.push([
      onTick(o, tick),
      onTick(h, tick),
      onTick(l, tick),
      onTick(c, tick),
      50_000 + Math.floor(next() * 400_000),
    ])
    c = o * (1 + (next() - 0.5) * 0.01)
  }
  return out.reverse()
}

const odds = (target: number, stop: number, avgR: number, se: number) => ({
  target,
  stop,
  time: 0.25,
  timeQ: TIME_Q,
  avgR,
  se,
})
const byHold = <T>(value: T) => Object.fromEntries(HOLDS.map((h) => [h, value]))

const NAMES = [
  ['BETA', 'Beta Textiles'],
  ['GAMMA', 'Gamma Power'],
  ['DELTA', 'Delta Chemicals'],
  ['EPSILON', 'Epsilon Foods'],
  ['ZETA', 'Zeta Motors'],
  ['ETA', 'Eta Pharma'],
  ['THETA', 'Theta Cement'],
  ['IOTA', 'Iota Software'],
  ['KAPPA', 'Kappa Steel'],
  ['LAMBDA', 'Lambda Finance'],
] as const
const INDUSTRIES = [
  'Textiles',
  'Power',
  'Chemicals',
  'Fast Moving Consumer Goods',
  'Automobile and Auto Components',
  'Healthcare',
  'Construction Materials',
  'Information Technology',
  'Metals and Mining',
  'Financial Services',
]

function rows() {
  const stock = (symbol: string, name: string, industry: string) => ({
    symbol,
    name,
    kind: 'stock',
    exchange: 'NSE',
    currency: 'INR',
    industry,
  })
  const alfa = {
    ...stock('ALFA', 'Alfa Industries', 'Capital Goods'),
    close: 1000,
    atr: 25,
    tick: 0.1,
    limit: 1012.5,
    stop: 950,
    target: 1075,
    setups: ['reclaim_ma20'],
    bandPct: 20,
    odds: byHold(odds(0.355, 0.395, 0.125, 0.006)),
    prevOdds: byHold(odds(0.335, 0.415, 0.125, 0.006)),
    resultsOn: '2027-01-13',
  }
  const middle = NAMES.map(([symbol, name], k) => ({
    ...stock(symbol, name, INDUSTRIES[k]!),
    ...(symbol === 'LAMBDA' ? { oldSignalDate: '2027-01-07' } : {}),
    close: 400,
    atr: 10,
    tick: 0.05,
    limit: 405,
    stop: 380,
    target: 430,
    setups: ['breakout_20d'],
    odds: byHold(
      odds(
        round3(0.35 - 0.005 * k),
        round3(0.4 + 0.005 * k),
        symbol === 'LAMBDA' ? 0.01 : 0.086,
        0.015,
      ),
    ),
  }))
  const mu = {
    ...stock('MU', 'Mu Tyres', 'Automobile and Auto Components'),
    close: 130000,
    atr: 2600,
    tick: 5,
    limit: 131300,
    stop: 124800,
    target: 137800,
    setups: ['bull_flag'],
    odds: byHold(odds(0.3, 0.45, 0.086, 0.015)),
  }
  return [alfa, ...middle, mu]
}

function readCalendar(): Holidays {
  return JSON.parse(
    readFileSync(new URL('engine/data/holidays.json', ROOT), 'utf8'),
  ) as Holidays
}

/** The 250 sessions up to `signal`, the list's calendar, and its exit dates. */
function marketDates(signal: string) {
  const all = sessionsBetween(readCalendar(), '2025-11-01', '2027-06-30')
  const k = all.indexOf(signal)
  const past = all.slice(k + 1 - PAST, k + 1)
  return {
    past,
    sessions: [...past, ...all.slice(k + 1, k + 1 + AHEAD)],
    entryDate: all[k + 1]!,
    lastExitDate: Object.fromEntries(HOLDS.map((h) => [h, all[k + Number(h)]])),
  }
}

export function makeExample() {
  const { past, sessions, entryDate, lastExitDate } = marketDates(SIGNAL)
  const list = rows()
  const latest = {
    markets: {
      NSE: {
        signalDate: SIGNAL,
        entryDate,
        lastExitDate,
        sessions,
        method: 'B',
        beatsPar: true,
        par: byHold(odds(0.33, 0.42, 0.086, 0.004)),
        perSek: 8.832,
        indexClose: 23456.7,
        indexAbove200d: true,
        shareAbove200d: 0.58,
      },
    },
    scanned: list.length,
    failed: [],
    checkedWithExchange: true,
    resultsChecked: true,
    rows: list,
  }
  const prices = {
    rows: list.map((row, i) => ({
      symbol: row.symbol,
      exchange: 'NSE',
      sessions: past,
      bars: bars(1000 + i, row.close, row.tick),
      splits: [],
      dividends: [],
      breaks: [],
    })),
  }
  return { latest, prices }
}

/** A quiet session at `close`, on the tick. */
const quiet = (close: number, tick: number) => [
  close,
  onTick(close * 1.004, tick),
  onTick(close * 0.996, tick),
  close,
  100_000,
]

const Q = [1000, 1010, 990, 1005, 1000]
/** ALFA from 12 Jan, the entry of the example order: bought at 1010, the target on 15 Jan. */
const ALFA_LATER = [
  [1010, 1015, 1000, 1005, 1000],
  Q,
  Q,
  [1040, 1080, 1035, 1070, 1000],
]

/**
 * The example on Fri 15 Jan: four more sessions, and chances that do not
 * beat par. The rows are those of 11 Jan.
 */
export function makeLater() {
  const { latest, prices } = makeExample()
  const { past, sessions, entryDate, lastExitDate } = marketDates(LATER)
  const added = past.filter((date) => date > SIGNAL)
  const ticks = new Map(latest.rows.map((row) => [row.symbol, row]))
  return {
    latest: {
      ...latest,
      markets: {
        NSE: {
          ...latest.markets.NSE,
          signalDate: LATER,
          entryDate,
          lastExitDate,
          sessions,
          beatsPar: false,
        },
      },
    },
    prices: {
      rows: prices.rows.map((row) => {
        const { close, tick } = ticks.get(row.symbol)!
        const extra =
          row.symbol === 'ALFA'
            ? ALFA_LATER
            : added.map(() => quiet(close, tick))
        return {
          ...row,
          sessions: past,
          bars: [...row.bars.slice(added.length), ...extra],
        }
      }),
    },
  }
}

/** The files of fixtures/contract that stay the same four sessions later. */
export const UNCHANGED = ['companies', 'record-2026-12'] as const

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const path = (folder: string, name: string) =>
    fileURLToPath(new URL(`fixtures/${folder}/${name}.json`, ROOT))
  for (const [folder, files] of [
    ['contract', makeExample()],
    ['contract-later', makeLater()],
  ] as const) {
    mkdirSync(fileURLToPath(new URL(`fixtures/${folder}/`, ROOT)), {
      recursive: true,
    })
    for (const [name, value] of Object.entries(files))
      writeFileSync(path(folder, name), `${JSON.stringify(value, null, 2)}\n`)
  }
  // seal.mjs refuses a folder without the published record.
  for (const name of UNCHANGED)
    copyFileSync(path('contract', name), path('contract-later', name))
  console.log('wrote fixtures/contract/ and fixtures/contract-later/')
}
