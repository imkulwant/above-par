// The trade rule swing-v1 on the device. Task 6.2 adds `follow`.
import type { Hold } from './contract.ts'

export interface RuleBar {
  date: string
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface RulePlan {
  limit: number
  stop: number
  target: number
  atr: number
  hold: Hold
}
