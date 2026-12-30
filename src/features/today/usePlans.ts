import { useLiveQuery } from 'dexie-react-hooks'
import { createContext, use, useMemo } from 'react'
import { dataClient, type FileResult } from '../../data/dataFiles/client'
import { accountInRupees, getSetting } from '../../data/repositories/settings'
import { listTrades } from '../../data/repositories/trades'
import type { Latest, MarketInfo } from '../../domain/contract'
import { isStale } from '../../domain/marketTime'
import { freeCash } from '../../domain/portfolio'
import {
  rankPlans,
  type PlanInputs,
  type PlanView,
} from '../../domain/planView'
import { useAsync } from '../../ui/useAsync'
import { useNow } from '../../ui/useNow'

export type PlansState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | {
      status: 'ready'
      /** Every row of the list, best chance first, for the chosen holding time. */
      plans: PlanView[]
      market: MarketInfo
      inputs: PlanInputs
      /** A later session has closed since the list was made. */
      stale: boolean
      /** The newest list could not be fetched, and this is the last saved copy. */
      saved: boolean
      /** False when the results calendar could not be read for this list. */
      resultsChecked: boolean
    }

/** Filled by the Today layout, so the list and the stock beside it share one copy. */
export const PlansContext = createContext<PlansState | null>(null)

export function usePlans(): PlansState {
  const state = use(PlansContext)
  if (!state) throw new Error('usePlans needs the Today layout around it.')
  return state
}

function problem(result: Exclude<FileResult<Latest>, { status: 'ready' }>) {
  switch (result.status) {
    case 'missing':
      return 'No data has been published yet.'
    case 'offline':
      return 'No connection, and no saved copy of the data yet.'
    case 'locked':
      return result.reason === 'no_key'
        ? 'This device is locked.'
        : 'The passphrase was changed. Enter the new one. Your trades and settings are still here.'
    case 'error':
      return result.message
  }
}

/** The settings, and the trades that take part of the account. */
const readSettings = async () => {
  const [costs, account, limits, hold, trades] = await Promise.all([
    getSetting('costs'),
    getSetting('account'),
    getSetting('limits'),
    getSetting('hold'),
    listTrades(),
  ])
  return { costs, account, limits, hold, trades }
}

/** A minute is close enough to notice that a session has closed. */
const STALE_CHECK_MS = 60_000

/**
 * Reads the list once and ranks it with the settings on this device. The
 * settings and trades are watched, so a new cost, holding time or trade
 * re-ranks at once.
 */
export function useLoadPlans(): PlansState {
  const latest = useAsync(() => dataClient.latest(), 'latest')
  const settings = useLiveQuery(readSettings)
  const now = useNow(STALE_CHECK_MS)

  const ranked = useMemo(() => {
    if (latest.status !== 'ready' || latest.value.status !== 'ready')
      return null
    if (!settings) return null
    const { costs, account, limits, hold, trades } = settings
    if (!costs || !account) return 'no_settings' as const
    const file = latest.value
    const market = file.value.markets.NSE
    const money = accountInRupees(account, market.perSek)
    // The list sizes real trades. "I bought this" works out paper ones.
    const inputs: PlanInputs = {
      costs: costs.NSE,
      limits: { account: money, ...limits },
      hold,
      freeCash: freeCash('real', trades, money, market.perSek),
    }
    return {
      plans: rankPlans(file.value.rows, market, inputs),
      market,
      inputs,
      saved: file.saved,
      resultsChecked: file.value.resultsChecked,
    }
  }, [latest, settings])

  if (latest.status === 'error')
    return { status: 'error', message: 'The list could not be read.' }
  if (latest.status === 'ready' && latest.value.status !== 'ready')
    return { status: 'error', message: problem(latest.value) }
  if (ranked === 'no_settings')
    return {
      status: 'error',
      message: 'Enter your costs and account in More first.',
    }
  if (!ranked) return { status: 'loading' }
  return {
    status: 'ready',
    ...ranked,
    stale: isStale(ranked.market.signalDate, ranked.market.sessions, now),
  }
}
