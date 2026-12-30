// Writes the example data every screen test uses: fixtures/contract/latest.json,
// prices.json, companies.json and the record of two months, and the same four sessions later in
// fixtures/contract-later/, for the trades. Prices and names are invented. The
// figures of ALFA are those of a real company on Yahoo on 26 Dec 2026, under the
// invented name. Sessions follow the real NSE calendar in engine/data/holidays.json.
// Run as: node scripts/make-example.ts
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  FIGURE_KEYS,
  type Figure,
  type FigureKey,
} from '../src/domain/contract.ts'

const ROOT = new URL('../', import.meta.url)
const SIGNAL = '2027-01-11'
/**
 * Four sessions after SIGNAL: the day Trades sees the example order reach its
 * target, and an evening without the results calendar.
 */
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
  ['DELTA', 'Delta Bank'],
  ['EPSILON', 'Epsilon Insurance'],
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
  'Financial Services',
  'Financial Services',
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
    news: [
      {
        title: 'Alfa Industries wins a turbine order',
        url: 'https://finance.yahoo.com/news/alfa-industries-wins-turbine-order.html',
        source: 'finance.yahoo.com',
        publishedAt: '2027-01-11T06:30:00Z',
      },
      {
        title: 'Alfa Industries & its board to consider results on 13 January',
        url: 'https://www.example.com/markets/alfa-industries-board-meeting.html',
        source: 'example.com',
        publishedAt: '2027-01-08T10:00:00Z',
      },
    ],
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

const year = (value: number): Figure => ({
  value,
  periodEnd: '2026-03-31',
  period: 'year',
})
const quarters = (value: number): Figure => ({
  value,
  periodEnd: '2026-09-30',
  period: 'fourQuarters',
})
const onDate = (value: number): Figure => ({
  value,
  periodEnd: '2026-09-30',
  period: 'date',
})
const NO_PROFIT: Figure = { missing: 'noProfit' }
const NEGATIVE_EQUITY: Figure = { missing: 'negativeEquity' }

/** A row of companies.json. Figures not given are "Not available". */
function company(
  symbol: string,
  group: string,
  kind: 'company' | 'lender' | 'insurer',
  figures: Partial<Record<FigureKey, Figure>>,
  grades: Partial<
    Record<'price' | 'growth' | 'profitability' | 'health' | 'overall', string>
  >,
  reportedIn: 'INR' | 'USD' = 'INR',
) {
  return {
    symbol,
    exchange: 'NSE',
    group,
    kind,
    reportedIn,
    figures: Object.fromEntries(
      FIGURE_KEYS.map((key) => [
        key,
        figures[key] ?? { missing: 'notAvailable' },
      ]),
    ),
    grades,
  }
}

/**
 * One company for each case the Company tab handles: ALFA complete, BETA with a
 * loss, GAMMA with negative equity, DELTA a lender, EPSILON an insurer without
 * a health grade, ZETA reporting in dollars, ETA with only its market value.
 * THETA has no row.
 */
function companies() {
  return {
    asOf: '2027-01-08',
    rows: [
      company(
        'ALFA',
        'Capital Goods',
        'company',
        {
          marketValue: onDate(887_312_335_000),
          shares: onDate(887_312_335),
          revenue: year(873_050_000_000),
          netIncome: quarters(70_320_000_000),
          eps: quarters(79.25),
          freeCashFlow: year(46_880_000_000),
          revenueGrowth1y: year(0.4479),
          revenueGrowth3y: year(0.2924),
          netIncomeGrowth1y: year(0.5202),
          netIncomeGrowth3y: year(0.16),
          equityGrowth1y: year(0.3509),
          grossMargin: year(0.194),
          operatingMargin: year(0.0865),
          netMargin: year(0.0581),
          returnOnEquity: year(0.3231),
          returnOnAssets: year(0.0838),
          debt: onDate(399_160_000_000),
          equity: onDate(182_630_000_000),
          debtToEquity: onDate(2.1856),
          cashFlowToDebt: year(0.14),
          equityToAssets: onDate(0.2543),
          priceToEarnings: quarters(12.6181),
          priceToSales: year(1.0163),
          priceToFreeCashFlow: year(18.9273),
          priceToBook: onDate(4.8585),
        },
        {
          price: 'B',
          growth: 'A',
          profitability: 'B',
          health: 'D',
          overall: 'B',
        },
      ),
      company(
        'BETA',
        'Consumer goods',
        'company',
        {
          marketValue: onDate(20_000_000_000),
          shares: onDate(50_000_000),
          revenue: year(12_000_000_000),
          netIncome: quarters(-850_000_000),
          eps: quarters(-17),
          freeCashFlow: quarters(-300_000_000),
          revenueGrowth1y: year(-0.042),
          revenueGrowth3y: year(0.018),
          netIncomeGrowth3y: NO_PROFIT,
          equityGrowth1y: year(-0.06),
          grossMargin: year(0.21),
          operatingMargin: year(-0.035),
          netMargin: year(-0.071),
          returnOnEquity: year(-0.12),
          returnOnAssets: year(-0.05),
          debt: onDate(4_500_000_000),
          equity: onDate(7_000_000_000),
          debtToEquity: onDate(0.6429),
          cashFlowToDebt: year(0.031),
          equityToAssets: onDate(0.41),
          priceToEarnings: NO_PROFIT,
          priceToSales: year(1.6667),
          priceToBook: onDate(2.8571),
        },
        {
          price: 'C',
          growth: 'E',
          profitability: 'E',
          health: 'C',
          overall: 'D',
        },
      ),
      company(
        'GAMMA',
        'Power',
        'company',
        {
          marketValue: onDate(80_000_000_000),
          shares: onDate(200_000_000),
          revenue: year(65_000_000_000),
          netIncome: quarters(1_200_000_000),
          eps: quarters(6),
          freeCashFlow: quarters(2_100_000_000),
          revenueGrowth1y: year(0.08),
          revenueGrowth3y: year(0.061),
          netIncomeGrowth1y: year(0.35),
          grossMargin: year(0.28),
          operatingMargin: year(0.11),
          netMargin: year(0.018),
          returnOnEquity: NEGATIVE_EQUITY,
          returnOnAssets: year(0.012),
          debt: onDate(95_000_000_000),
          equity: onDate(-2_000_000_000),
          debtToEquity: NEGATIVE_EQUITY,
          cashFlowToDebt: year(0.09),
          equityToAssets: onDate(-0.02),
          priceToEarnings: quarters(66.6667),
          priceToSales: year(1.2308),
          priceToFreeCashFlow: quarters(38.0952),
          priceToBook: NEGATIVE_EQUITY,
        },
        {
          price: 'D',
          growth: 'B',
          profitability: 'D',
          health: 'E',
          overall: 'D',
        },
      ),
      company(
        'DELTA',
        'Lenders',
        'lender',
        {
          marketValue: onDate(600_000_000_000),
          shares: onDate(1_500_000_000),
          revenue: year(310_000_000_000),
          netIncome: quarters(68_000_000_000),
          eps: quarters(45.33),
          revenueGrowth1y: year(0.14),
          revenueGrowth3y: year(0.17),
          netIncomeGrowth1y: year(0.19),
          netIncomeGrowth3y: year(0.22),
          equityGrowth1y: year(0.15),
          operatingMargin: year(0.29),
          netMargin: year(0.22),
          returnOnEquity: year(0.152),
          returnOnAssets: year(0.0171),
          debt: onDate(520_000_000_000),
          equity: onDate(450_000_000_000),
          debtToEquity: onDate(1.1556),
          equityToAssets: onDate(0.1124),
          priceToEarnings: quarters(8.8235),
          priceToSales: year(1.9355),
          priceToBook: onDate(1.3333),
        },
        {
          price: 'A',
          growth: 'B',
          profitability: 'B',
          health: 'C',
          overall: 'B',
        },
      ),
      company(
        'EPSILON',
        'Financial companies',
        'insurer',
        {
          marketValue: onDate(400_000_000_000),
          shares: onDate(1_000_000_000),
          revenue: year(820_000_000_000),
          netIncome: quarters(18_000_000_000),
          eps: quarters(18),
          freeCashFlow: quarters(45_000_000_000),
          revenueGrowth1y: year(0.09),
          revenueGrowth3y: year(0.12),
          netIncomeGrowth1y: year(0.11),
          netIncomeGrowth3y: year(0.08),
          equityGrowth1y: year(0.13),
          netMargin: year(0.022),
          returnOnEquity: year(0.142),
          returnOnAssets: year(0.0061),
          equity: onDate(130_000_000_000),
          equityToAssets: onDate(0.044),
          priceToEarnings: quarters(22.2222),
          priceToSales: year(0.4878),
          priceToFreeCashFlow: quarters(8.8889),
          priceToBook: onDate(3.0769),
        },
        { price: 'C', growth: 'B', profitability: 'C', overall: 'C' },
      ),
      company(
        'ZETA',
        'Automobile and Auto Components',
        'company',
        {
          marketValue: onDate(1_200_000_000_000),
          shares: onDate(3_000_000_000),
          revenue: quarters(1_891_055_583_000),
          netIncome: quarters(306_680_247_000),
          eps: quarters(102.23),
          freeCashFlow: quarters(250_000_000_000),
          revenueGrowth1y: year(0.0457),
          revenueGrowth3y: year(0.0344),
          netIncomeGrowth1y: year(0.031),
          netIncomeGrowth3y: year(0.045),
          equityGrowth1y: year(0.05),
          grossMargin: year(0.31),
          operatingMargin: year(0.2028),
          netMargin: year(0.163),
          returnOnEquity: year(0.29),
          returnOnAssets: year(0.18),
          debt: onDate(85_000_000_000),
          equity: onDate(1_050_000_000_000),
          debtToEquity: onDate(0.081),
          cashFlowToDebt: quarters(3.9),
          equityToAssets: onDate(0.63),
          priceToEarnings: quarters(3.9129),
          priceToSales: quarters(0.6346),
          priceToFreeCashFlow: quarters(4.8),
          priceToBook: onDate(1.1429),
        },
        {
          price: 'A',
          growth: 'C',
          profitability: 'A',
          health: 'A',
          overall: 'A',
        },
        'USD',
      ),
      company(
        'ETA',
        'Healthcare',
        'company',
        { marketValue: onDate(16_000_000_000) },
        {},
      ),
    ],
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
  return { latest, prices, companies: companies(), ...records() }
}

/** Ten of the example's stocks, in the order the record takes them. */
const RECORD_SYMBOLS = [
  'ALFA',
  'BETA',
  'GAMMA',
  'DELTA',
  'EPSILON',
  'ZETA',
  'ETA',
  'THETA',
  'IOTA',
  'KAPPA',
] as const
/**
 * Every recorded plan has a close of 1000 and an ATR of 25: the stop 2 ATR
 * under the close, the target 3 ATR over it. One R is 2 ATR, so a fill at
 * the limit that reaches the target or the stop makes +1.25R or −1.25R.
 */
const RECORD_PLAN = {
  limit: 1012.5,
  stop: 950,
  target: 1075,
  profit: 0.48,
  par: 0.46,
}
const ONE_R = 50
/** The same rule for every stock of a signal day, after costs. */
const ALL_STOCKS = { averageR: -0.02, profitRate: 0.45 }

interface RecordedPlan {
  id: string
  symbol: string
  exchange: 'NSE'
  signalDate: string
  entryDate: string
  hold: number
  rank: number
  limit: number
  stop: number
  target: number
  profit: number
  par: number
  status: 'waiting' | 'open' | 'not_filled' | 'paused' | 'void' | 'closed'
  fill?: number
  exit?: number
  exitDate?: string
  exitReason?: 'target' | 'stop' | 'time'
  r?: number
  session?: number
}

/**
 * The record of what the nightly run published, in the file of each signal
 * day's month: the 30 closed plans of 4 weeks of src/domain/trackRecord.test.ts,
 * 20 signalled on the first 20 sessions of December and 10 on the first 5
 * of January; one plan of each other status; and one closed plan of 1 week.
 * Every signal day of a closed plan has a row for all stocks.
 */
function records() {
  const all = sessionsBetween(readCalendar(), '2026-12-01', '2027-01-31')
  const at = (day: string, k: number) => all[all.indexOf(day) + k]!
  const upTo = (day: string) => (day > SIGNAL ? SIGNAL : day)
  const december = all.filter((d) => d < '2027-01-01')
  const january = all.filter((d) => d >= '2027-01-01' && d < SIGNAL)
  const signalDays = [
    ...december.slice(0, 20),
    ...january.slice(0, 5).flatMap((d) => [d, d]),
  ]

  const plans: RecordedPlan[] = []
  const add = (
    signalDate: string,
    symbol: string,
    hold: number,
    status: RecordedPlan['status'],
    outcome: Partial<RecordedPlan> = {},
  ) => {
    const entryDate = at(signalDate, 1)
    plans.push({
      id: `${entryDate}-${symbol}-${hold}`,
      symbol,
      exchange: 'NSE',
      signalDate,
      entryDate,
      hold,
      rank:
        1 +
        plans.filter((p) => p.signalDate === signalDate && p.hold === hold)
          .length,
      ...RECORD_PLAN,
      status,
      ...outcome,
    })
  }
  /** Bought at the limit and sold on the session `k` after the entry. */
  const closed = (
    signalDate: string,
    k: number,
    exitReason: 'target' | 'stop' | 'time',
    r: number,
  ) => {
    const entryDate = at(signalDate, 1)
    const exitDate = upTo(at(entryDate, k))
    return {
      fill: RECORD_PLAN.limit,
      exit: round2(RECORD_PLAN.limit + r * ONE_R),
      exitDate,
      exitReason,
      r,
      session: all.indexOf(exitDate) - all.indexOf(entryDate) + 1,
    }
  }

  // One plan held to its last session with 0.05R, less than the cost; then
  // 14 that reach the target and 15 that reach the stop, in turn.
  signalDays.forEach((day, i) => {
    const symbol = RECORD_SYMBOLS[i % RECORD_SYMBOLS.length]!
    const outcome =
      i === 0
        ? closed(day, 19, 'time', 0.05)
        : i % 2 === 1 && i < 29
          ? closed(day, 3, 'target', 1.25)
          : closed(day, 2, 'stop', -1.25)
    add(day, symbol, 20, 'closed', outcome)
  })
  add(
    december[0]!,
    'ZETA',
    5,
    'closed',
    closed(december[0]!, 2, 'target', 1.25),
  )
  add(december.at(-2)!, 'DELTA', 20, 'paused')
  add(december.at(-1)!, 'EPSILON', 20, 'void')
  add(at(SIGNAL, -1), 'BETA', 20, 'open', {
    fill: RECORD_PLAN.limit,
    session: 1,
  })
  add(at(SIGNAL, -1), 'GAMMA', 20, 'not_filled')
  add(SIGNAL, 'ALFA', 20, 'waiting')

  const days = [
    ...new Set(
      plans
        .filter((p) => p.status === 'closed')
        .map((p) => `${p.signalDate} ${p.hold}`),
    ),
  ].map((key) => {
    const [signalDate, hold] = key.split(' ')
    return {
      signalDate: signalDate!,
      exchange: 'NSE' as const,
      hold: Number(hold),
      ...ALL_STOCKS,
    }
  })

  const file = (month: string) => ({
    plans: plans
      .filter((p) => p.signalDate.startsWith(month))
      .sort(
        (a, b) => a.signalDate.localeCompare(b.signalDate) || a.rank - b.rank,
      ),
    days: days
      .filter((d) => d.signalDate.startsWith(month))
      .sort(
        (a, b) => a.signalDate.localeCompare(b.signalDate) || a.hold - b.hold,
      ),
  })
  return {
    'record-2026-12': file('2026-12'),
    'record-2027-01': file('2027-01'),
  }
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
      // The NSE's calendar could not be read that evening, so no row has a
      // result date: the scan never guesses one.
      resultsChecked: false,
      rows: latest.rows.map((row) =>
        Object.fromEntries(
          Object.entries(row).filter(([key]) => key !== 'resultsOn'),
        ),
      ),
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

/**
 * The files of fixtures/contract that the later example copies unchanged.
 * The record is not followed further: no screen reads it four sessions on.
 */
export const UNCHANGED = [
  'companies',
  'record-2026-12',
  'record-2027-01',
] as const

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
