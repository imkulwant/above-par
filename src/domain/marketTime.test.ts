import { expect, test } from 'vitest'
import {
  isStale,
  lastFinishedSession,
  plannedDay,
  sessionAfter,
  sessionTimes,
  staleText,
  stockholmTime,
} from './marketTime.ts'

const sessions = ['2027-01-08', '2027-01-11', '2027-01-12', '2027-01-13']
const at = (iso: string) => Date.parse(iso)

test('opening and closing times in Stockholm, in winter and summer', () => {
  expect(stockholmTime(sessionTimes('2027-01-12').opens)).toBe('04:45')
  expect(stockholmTime(sessionTimes('2027-01-12').closes)).toBe('11:00')
  expect(stockholmTime(sessionTimes('2027-07-12').opens)).toBe('05:45')
  expect(stockholmTime(sessionTimes('2027-07-12').closes)).toBe('12:00')
})

test('the last finished session, and when a list is old', () => {
  expect(lastFinishedSession(sessions, at('2027-01-12T09:59:59Z'))).toBe(
    '2027-01-11',
  )
  expect(lastFinishedSession(sessions, at('2027-01-12T10:00:00Z'))).toBe(
    '2027-01-12',
  )
  expect(isStale('2027-01-11', sessions, at('2027-01-12T03:00:00Z'))).toBe(
    false,
  )
  expect(isStale('2027-01-11', sessions, at('2027-01-12T10:00:00Z'))).toBe(true)
  expect(isStale('2027-01-11', sessions, at('2027-06-01T10:00:00Z'))).toBe(true)
  expect(staleText('2026-12-22')).toBe(
    'This list is from Tue 22 Dec. Prices have moved, so do not buy from it.',
  )
})

test('later sessions and planned days', () => {
  expect(sessionAfter(sessions, '2027-01-08', 2)).toBe('2027-01-12')
  expect(sessionAfter(sessions, '2027-01-13', 1)).toBeNull()
  expect(plannedDay('2027-02-09')).toBe('Tue 9 Feb')
  expect(plannedDay('2028-01-04', '2028-01-01')).toBe(
    'Tue 4 Jan (holidays not confirmed)',
  )
})
