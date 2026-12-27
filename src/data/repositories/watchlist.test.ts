import { beforeEach, expect, test } from 'vitest'
import { resetDb } from '../../test/db'
import { isWatched, toggleWatched, watchedSymbols } from './watchlist'

beforeEach(resetDb)

test('toggling twice watches and then forgets a stock', async () => {
  expect(await isWatched('ALFA')).toBe(false)
  expect(await toggleWatched('ALFA')).toBe(true)
  expect(await isWatched('ALFA')).toBe(true)
  expect(await watchedSymbols()).toEqual(['ALFA'])
  expect(await toggleWatched('ALFA')).toBe(false)
  expect(await watchedSymbols()).toEqual([])
})

test('the list is in alphabetical order', async () => {
  await toggleWatched('GAMA')
  await toggleWatched('ALFA')
  expect(await watchedSymbols()).toEqual(['ALFA', 'GAMA'])
})
