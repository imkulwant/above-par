import type { CompanyRow, Figure, FigureKey, LatestRow } from './contract.ts'
import {
  formatCrore,
  formatDay,
  formatDayWithYear,
  formatMoney,
  formatNumber,
  formatPercentage,
  formatRatio,
} from './format.ts'

// The words for the company figures. Every figure has its period beside it,
// and a missing one says why, never a guess.

export interface FigureLine {
  key: FigureKey
  label: string
  value: string
  period: string | null
}

export interface FigureGroup {
  title: 'Size' | 'Results' | 'Growth' | 'Margins' | 'Health' | 'Valuation'
  lines: FigureLine[]
}

type Style = 'crore' | 'count' | 'perShare' | 'percentage' | 'ratio'

const FIGURES: Record<FigureKey, { label: string; style: Style }> = {
  marketValue: { label: 'Market value', style: 'crore' },
  shares: { label: 'Number of shares', style: 'count' },
  revenue: { label: 'Revenue', style: 'crore' },
  netIncome: { label: 'Net income', style: 'crore' },
  eps: { label: 'Earnings per share', style: 'perShare' },
  freeCashFlow: { label: 'Free cash flow', style: 'crore' },
  revenueGrowth1y: {
    label: 'Revenue, against a year earlier',
    style: 'percentage',
  },
  revenueGrowth3y: {
    label: 'Revenue, per year over 3 years',
    style: 'percentage',
  },
  netIncomeGrowth1y: {
    label: 'Net income, against a year earlier',
    style: 'percentage',
  },
  netIncomeGrowth3y: {
    label: 'Net income, per year over 3 years',
    style: 'percentage',
  },
  equityGrowth1y: {
    label: 'Equity, against a year earlier',
    style: 'percentage',
  },
  grossMargin: { label: 'Gross margin', style: 'percentage' },
  operatingMargin: { label: 'Operating margin', style: 'percentage' },
  netMargin: { label: 'Net margin', style: 'percentage' },
  returnOnEquity: { label: 'Return on equity', style: 'percentage' },
  returnOnAssets: { label: 'Return on assets', style: 'percentage' },
  debt: { label: 'Debt', style: 'crore' },
  equity: { label: 'Equity', style: 'crore' },
  debtToEquity: { label: 'Debt to equity', style: 'ratio' },
  cashFlowToDebt: { label: 'Operating cash flow to debt', style: 'ratio' },
  equityToAssets: { label: 'Equity to assets', style: 'percentage' },
  priceToEarnings: { label: 'Price to earnings', style: 'ratio' },
  priceToSales: { label: 'Price to sales', style: 'ratio' },
  priceToFreeCashFlow: { label: 'Price to free cash flow', style: 'ratio' },
  priceToBook: { label: 'Price to book', style: 'ratio' },
}

const GROUPS: readonly (readonly [
  FigureGroup['title'],
  readonly FigureKey[],
])[] = [
  ['Size', ['marketValue', 'shares']],
  ['Results', ['revenue', 'netIncome', 'eps', 'freeCashFlow']],
  [
    'Growth',
    [
      'revenueGrowth1y',
      'revenueGrowth3y',
      'netIncomeGrowth1y',
      'netIncomeGrowth3y',
      'equityGrowth1y',
    ],
  ],
  [
    'Margins',
    [
      'grossMargin',
      'operatingMargin',
      'netMargin',
      'returnOnEquity',
      'returnOnAssets',
    ],
  ],
  [
    'Health',
    ['debt', 'equity', 'debtToEquity', 'cashFlowToDebt', 'equityToAssets'],
  ],
  [
    'Valuation',
    ['priceToEarnings', 'priceToSales', 'priceToFreeCashFlow', 'priceToBook'],
  ],
]

const MISSING = {
  notAvailable: 'Not available',
  noProfit: 'No profit',
  negativeEquity: 'Negative equity',
} as const

const PERIODS = {
  fourQuarters: 'Four quarters to',
  year: 'Year to',
  date: 'On',
} as const

function written(style: Style, value: number): string {
  switch (style) {
    case 'crore':
      return formatCrore(value)
    case 'count':
      return formatNumber(value)
    case 'perShare':
      return formatMoney(value, 'INR', 2)
    case 'percentage':
      return formatPercentage(value)
    case 'ratio':
      return formatRatio(value)
  }
}

function figureLine(key: FigureKey, figure: Figure): FigureLine {
  const { label, style } = FIGURES[key]
  if ('missing' in figure)
    return { key, label, value: MISSING[figure.missing], period: null }
  return {
    key,
    label,
    value: written(style, figure.value),
    period: `${PERIODS[figure.period]} ${formatDayWithYear(figure.periodEnd)}`,
  }
}

/** The figures of one company in six groups, each with its period. */
export function companyGroups(row: CompanyRow): FigureGroup[] {
  return GROUPS.map(([title, keys]) => ({
    title,
    lines: keys.map((key) => figureLine(key, row.figures[key])),
  }))
}

/**
 * The announced result dates of the stocks asked for, from today on, soonest
 * first and each stock once. A stock without an announced date is left out.
 */
export function upcomingResults(
  rows: readonly LatestRow[],
  symbols: readonly string[],
  today: string,
): { symbol: string; name: string; resultsOn: string }[] {
  const wanted = new Set(symbols)
  const found = new Map<
    string,
    { symbol: string; name: string; resultsOn: string }
  >()
  for (const row of rows) {
    if (!wanted.has(row.symbol) || !row.resultsOn || row.resultsOn < today)
      continue
    found.set(row.symbol, {
      symbol: row.symbol,
      name: row.name,
      resultsOn: row.resultsOn,
    })
  }
  return [...found.values()].sort(
    (a, b) =>
      a.resultsOn.localeCompare(b.resultsOn) ||
      a.symbol.localeCompare(b.symbol),
  )
}

/**
 * The result date of one stock: an announced date from today on, or that none
 * is announced. When the calendar could not be read it says only that.
 */
export function resultsLine(
  resultsOn: string | undefined,
  checked: boolean,
  today: string,
): string {
  if (!checked) return 'Result dates unavailable'
  if (resultsOn && resultsOn >= today)
    return `Results on ${formatDay(resultsOn)}`
  return 'No date announced yet'
}
