import { expect, test } from 'vitest'
import { parseNumber } from './numbers.ts'

const ok = (text: string, max = 4) => parseNumber(text, max)

test.each([
  ['0', 0],
  ['0,25', 0.25],
  ['0.25', 0.25],
  ['1012,50', 1012.5],
  ['1 012,50', 1012.5],
  ['1\u00a0012,50', 1012.5],
  ['1\u202f012,50', 1012.5],
  [' 500 000 ', 500000],
  ['0,1187', 0.1187],
])('reads %s', (text, value) => expect(ok(text)).toEqual({ ok: true, value }))

test.each([
  '1.012,50',
  '1,012.50',
  '1 0125',
  '12 34',
  '-1',
  '1e3',
  'abc',
  '0,',
  ',5',
  '₹50',
])('refuses %s', (text) =>
  expect(ok(text)).toEqual({ ok: false, reason: 'format' }),
)

test('refuses nothing and too many decimals', () => {
  expect(ok('  ')).toEqual({ ok: false, reason: 'empty' })
  // A price: never read as 1.012.
  expect(ok('1,012', 2)).toEqual({ ok: false, reason: 'decimals' })
})
