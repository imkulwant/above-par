// Times of the NSE's sessions, shown in Stockholm time. India has no clock
// change, so its offset is fixed. No function here reads the clock.
import { formatDay } from './format.ts'

const INDIA_OFFSET_MS = (5 * 60 + 30) * 60_000

function indiaTime(date: string, hours: number, minutes: number): number {
  const [year, month, day] = date.split('-').map(Number) as [
    number,
    number,
    number,
  ]
  return Date.UTC(year, month - 1, day, hours, minutes) - INDIA_OFFSET_MS
}

/** Epoch ms of 09:15 and 15:30 in India. */
export function sessionTimes(date: string): { opens: number; closes: number } {
  return { opens: indiaTime(date, 9, 15), closes: indiaTime(date, 15, 30) }
}

const STOCKHOLM = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Stockholm',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** '04:45' */
export function stockholmTime(ms: number): string {
  return STOCKHOLM.format(ms)
}

export function lastFinishedSession(
  sessions: readonly string[],
  now: number,
): string | null {
  let last: string | null = null
  for (const day of sessions) {
    if (sessionTimes(day).closes <= now) last = day
    else break
  }
  return last
}

/** True once a later session has closed: the list's prices have moved since. */
export function isStale(
  signalDate: string,
  sessions: readonly string[],
  now: number,
): boolean {
  const last = lastFinishedSession(sessions, now)
  return last !== null && last > signalDate
}

export function staleText(signalDate: string): string {
  return `This list is from ${formatDay(signalDate)}. Prices have moved, so do not buy from it.`
}

/** count 1 is the next session. null when the list does not reach that far. */
export function sessionAfter(
  sessions: readonly string[],
  date: string,
  count: number,
): string | null {
  const i = sessions.indexOf(date)
  if (i < 0) return null
  return sessions[i + count] ?? null
}

/** A day from the calendar, marked when its holidays are not confirmed yet. */
export function plannedDay(date: string, provisionalFrom?: string): string {
  const day = formatDay(date)
  return provisionalFrom !== undefined && date >= provisionalFrom
    ? `${day} (holidays not confirmed)`
    : day
}
