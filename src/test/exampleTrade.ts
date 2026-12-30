// The example trade of docs/plans/phase-6.md: ALFA, 77 shares, signal 11 Jan
// 2027, entry 12 Jan, 20 sessions, last day 9 Feb, bought at 1010 with the
// resident costs. Shared by the tests of Phase 6.
import cases from '../../fixtures/costs/cases.json'
import type { CostSettings } from '../domain/costs.ts'
import type { NewTrade, Trade } from '../domain/types.ts'

export const RESIDENT = cases[0]!.costs as CostSettings

export const exampleNewTrade: NewTrade = {
  planId: '2027-01-12-ALFA-20',
  kind: 'real',
  symbol: 'ALFA',
  name: 'Alfa Industries',
  status: 'open',
  plan: {
    limit: 1012.5,
    stop: 950,
    target: 1075,
    atr: 25,
    hold: 20,
    tick: 0.1,
    signalDate: '2027-01-11',
    entryDate: '2027-01-12',
    lastExitDate: '2027-02-09',
  },
  shares: 77,
  fill: 1010,
  fillDate: '2027-01-12',
  exit: null,
  exitDate: null,
  exitReason: null,
  costs: RESIDENT,
  realCosts: null,
  fxAtBuy: 0.1132,
  fxAtSell: null,
  exitsSetAt: null,
  notes: '',
  splitsApplied: [],
}

export const exampleTrade: Trade = {
  ...exampleNewTrade,
  id: 'alfa-trade',
  createdAt: 0,
  updatedAt: 0,
}
