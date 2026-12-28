import type { Hold } from '../../domain/contract'

/** Holding times in sessions, named in weeks of five sessions. */
export const HOLD_OPTIONS: readonly { value: Hold; label: string }[] = [
  { value: 5, label: '1 week' },
  { value: 10, label: '2 weeks' },
  { value: 20, label: '4 weeks' },
  { value: 40, label: '8 weeks' },
  { value: 60, label: '12 weeks' },
]
