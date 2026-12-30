import { expect, test } from 'vitest'
import { backupOverdue } from './backupReminder.ts'

const DAY = 86_400_000
const NOW = Date.UTC(2027, 0, 11, 13)

test('a change left unsaved for more than 14 days makes a backup overdue', () => {
  expect(backupOverdue({ oldestUnsavedAt: null, now: NOW })).toBe(false)
  expect(backupOverdue({ oldestUnsavedAt: NOW - 14 * DAY, now: NOW })).toBe(
    false,
  )
  expect(backupOverdue({ oldestUnsavedAt: NOW - 14 * DAY - 1, now: NOW })).toBe(
    true,
  )
  expect(backupOverdue({ oldestUnsavedAt: NOW - 15 * DAY, now: NOW })).toBe(
    true,
  )
})
