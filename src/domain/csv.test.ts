import { expect, test } from 'vitest'
import { exampleTrade } from '../test/exampleTrade.ts'
import { tradesCsv } from './csv.ts'
import type { Trade } from './types.ts'

const HEADER =
  'kind,status,symbol,name,signal_date,entry_date,hold_sessions,shares,limit,stop,target,bought_at,bought_on,sold_at,sold_on,reason,costs_inr,profit_inr,result_r,sek_per_inr_bought,sek_per_inr_sold,profit_sek,notes'

const sold: Trade = {
  ...exampleTrade,
  status: 'closed',
  exit: 1075,
  exitDate: '2027-01-15',
  exitReason: 'target',
  fxAtSell: 0.114,
  notes: '=1+1',
}

const lines = (csv: string) => csv.slice(1).split('\r\n')

test('one row per trade, after a byte order mark and the header', () => {
  const csv = tradesCsv([exampleTrade, sold])
  expect(csv.startsWith(`\uFEFF${HEADER}\r\n`)).toBe(true)
  expect(csv.endsWith('\r\n')).toBe(true)
  expect(lines(csv).slice(1, 3)).toEqual([
    // The result columns stay empty until a trade is closed.
    'real,open,ALFA,Alfa Industries,2027-01-11,2027-01-12,20,77,1012.5,950,1075,1010,2027-01-12,,,,,,,0.1132,,,',
    "real,closed,ALFA,Alfa Industries,2027-01-11,2027-01-12,20,77,1012.5,950,1075,1010,2027-01-12,1075,2027-01-15,target,193.49,4811.51,1.2497,0.1132,0.114,610.73,'=1+1",
  ])
})

test('text a spreadsheet would run, or that breaks a field, is made safe', () => {
  const row = (change: Partial<Trade>) =>
    lines(tradesCsv([{ ...exampleTrade, ...change }]))[1]!
  expect(row({ notes: '+SUM(A1)' }).endsWith(",'+SUM(A1)")).toBe(true)
  expect(row({ notes: '-2' }).endsWith(",'-2")).toBe(true)
  expect(row({ notes: '@cmd' }).endsWith(",'@cmd")).toBe(true)
  expect(row({ name: 'Alfa, Beta' })).toContain(',"Alfa, Beta",')
  expect(row({ notes: 'He said "hold"' }).endsWith(',"He said ""hold"""')).toBe(
    true,
  )
  expect(tradesCsv([{ ...exampleTrade, notes: 'one\ntwo' }])).toContain(
    ',"one\ntwo"\r\n',
  )
})
