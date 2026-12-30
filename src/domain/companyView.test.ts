import { describe, expect, it } from 'vitest'
import {
  FIGURE_KEYS,
  type CompanyRow,
  type Figure,
  type FigureKey,
  type LatestRow,
} from './contract.ts'
import { companyGroups, resultsLine, upcomingResults } from './companyView.ts'

const NOT_AVAILABLE: Figure = { missing: 'notAvailable' }

function company(figures: Partial<Record<FigureKey, Figure>>): CompanyRow {
  return {
    symbol: 'ALFA',
    exchange: 'NSE',
    group: 'Capital Goods',
    kind: 'company',
    reportedIn: 'INR',
    figures: {
      ...(Object.fromEntries(
        FIGURE_KEYS.map((key) => [key, NOT_AVAILABLE]),
      ) as Record<FigureKey, Figure>),
      ...figures,
    },
    grades: {},
  }
}

const ALFA = company({
  revenue: { value: 873_050_000_000, periodEnd: '2026-03-31', period: 'year' },
  netIncome: {
    value: 70_320_000_000,
    periodEnd: '2026-09-30',
    period: 'fourQuarters',
  },
  debt: { value: 399_160_000_000, periodEnd: '2026-09-30', period: 'date' },
  operatingMargin: { value: 0.0865, periodEnd: '2026-03-31', period: 'year' },
  debtToEquity: { value: 2.1856, periodEnd: '2026-09-30', period: 'date' },
  eps: { value: 79.25, periodEnd: '2026-09-30', period: 'fourQuarters' },
  shares: { value: 887_312_335, periodEnd: '2026-09-30', period: 'date' },
  priceToEarnings: { missing: 'noProfit' },
  priceToBook: { missing: 'negativeEquity' },
})

const line = (row: CompanyRow, key: FigureKey) =>
  companyGroups(row)
    .flatMap((group) => group.lines)
    .find((l) => l.key === key)

describe('companyGroups', () => {
  it('shows every figure once, in six groups', () => {
    const groups = companyGroups(ALFA)
    expect(groups.map((g) => g.title)).toEqual([
      'Size',
      'Results',
      'Growth',
      'Margins',
      'Health',
      'Valuation',
    ])
    const keys = groups.flatMap((g) => g.lines.map((l) => l.key))
    expect([...keys].sort()).toEqual([...FIGURE_KEYS].sort())
    const margins = groups.find((g) => g.title === 'Margins')!
    expect(margins.lines.map((l) => l.key)).toContain('returnOnEquity')
    expect(margins.lines.map((l) => l.key)).toContain('returnOnAssets')
  })

  it('names the period beside every figure', () => {
    expect(line(ALFA, 'revenue')).toEqual({
      key: 'revenue',
      label: 'Revenue',
      value: '₹87,305 crore',
      period: 'Year to 31 Mar 2026',
    })
    expect(line(ALFA, 'netIncome')?.period).toBe('Four quarters to 30 Sep 2026')
    expect(line(ALFA, 'debt')?.period).toBe('On 30 Sep 2026')
  })

  it('writes shares, ratios and amounts per share in their own way', () => {
    expect(line(ALFA, 'operatingMargin')?.value).toBe('8.7%')
    expect(line(ALFA, 'debtToEquity')?.value).toBe('2.19')
    expect(line(ALFA, 'eps')?.value).toBe('₹79.25')
    expect(line(ALFA, 'shares')?.value).toBe('887,312,335')
  })

  it('says why a figure is missing, without a period', () => {
    expect(line(ALFA, 'grossMargin')).toMatchObject({
      value: 'Not available',
      period: null,
    })
    expect(line(ALFA, 'priceToEarnings')).toMatchObject({
      value: 'No profit',
      period: null,
    })
    expect(line(ALFA, 'priceToBook')).toMatchObject({
      value: 'Negative equity',
      period: null,
    })
  })
})

describe('upcomingResults', () => {
  const row = (symbol: string, resultsOn?: string) =>
    ({
      symbol,
      name: `${symbol[0]}${symbol.slice(1).toLowerCase()} Ltd`,
      ...(resultsOn ? { resultsOn } : {}),
    }) as LatestRow

  const rows = [
    row('ALFA', '2027-01-13'),
    row('BETA', '2027-01-08'),
    row('GAMMA', '2027-01-12'),
    row('ZETA', '2027-01-11'),
    row('ETA'),
  ]

  it('lists the announced dates of the stocks asked for, soonest first', () => {
    expect(
      upcomingResults(
        rows,
        ['ALFA', 'ZETA', 'ALFA', 'BETA', 'ETA', 'THETA'],
        '2027-01-11',
      ),
    ).toEqual([
      { symbol: 'ZETA', name: 'Zeta Ltd', resultsOn: '2027-01-11' },
      { symbol: 'ALFA', name: 'Alfa Ltd', resultsOn: '2027-01-13' },
    ])
  })

  it('is empty when nothing asked for has a date', () => {
    expect(upcomingResults(rows, ['ETA'], '2027-01-11')).toEqual([])
    expect(upcomingResults(rows, [], '2027-01-11')).toEqual([])
  })
})

describe('resultsLine', () => {
  it('names an announced date from today on', () => {
    expect(resultsLine('2027-01-13', true, '2027-01-11')).toBe(
      'Results on Wed 13 Jan',
    )
    expect(resultsLine('2027-01-11', true, '2027-01-11')).toBe(
      'Results on Mon 11 Jan',
    )
  })
  it('says no date is announced, and never guesses one', () => {
    expect(resultsLine(undefined, true, '2027-01-11')).toBe(
      'No date announced yet',
    )
    expect(resultsLine('2027-01-08', true, '2027-01-11')).toBe(
      'No date announced yet',
    )
  })
  it('does not claim there is no date when the calendar was not read', () => {
    expect(resultsLine(undefined, false, '2027-01-11')).toBe(
      'Result dates unavailable',
    )
    expect(resultsLine('2027-01-13', false, '2027-01-11')).toBe(
      'Result dates unavailable',
    )
  })
})
