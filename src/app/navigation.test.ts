import { expect, test } from 'vitest'
import { NAV_ITEMS, tabFor } from './navigation'

test('lists the five tabs in order', () => {
  expect(NAV_ITEMS.map((item) => item.label)).toEqual([
    'Today',
    'Trades',
    'Portfolio',
    'Record',
    'More',
  ])
})

test.each([
  ['/', 'today'],
  ['/stock/ALFA', 'today'],
  ['/watchlist', 'today'],
  ['/trades', 'trades'],
  ['/trades/t1', 'trades'],
  ['/portfolio', 'portfolio'],
  ['/record', 'record'],
  ['/more', 'more'],
  ['/more/costs', 'more'],
  ['/nothing', null],
  ['/tradesman', null],
])('%s belongs to %s', (path, tab) => {
  expect(tabFor(path)).toBe(tab)
})
