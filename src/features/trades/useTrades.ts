import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo } from 'react'
import { dataClient } from '../../data/dataFiles/client'
import { listCheckedTrades, updateTrade } from '../../data/repositories/trades'
import { adviceFor, applySplits, type Advice } from '../../domain/advice'
import type { MarketInfo, PriceRow } from '../../domain/contract'
import type { Trade } from '../../domain/types'
import { useAsync } from '../../ui/useAsync'
import { useNow } from '../../ui/useNow'
import { useLoadPrices } from '../today/usePrices'

export interface TradeItem {
  trade: Trade
  advice: Advice
  /** The stock's prices, when it is in the files and they are read. */
  prices: PriceRow | undefined
}

export type TradesState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; trades: TradeItem[]; market: MarketInfo }

/** A minute is close enough to notice that a session has closed. */
const ADVICE_CHECK_MS = 60_000

const active = (t: Trade) => t.status === 'ordered' || t.status === 'open'

/**
 * Every trade on the device with the advice for today. A split or bonus
 * issue is worked into a trade once and stored, so it is never applied twice.
 */
export function useTrades(): TradesState {
  // A damaged trade throws here, and the screen's error boundary says so.
  const trades = useLiveQuery(listCheckedTrades)
  const latest = useAsync(() => dataClient.latest(), 'latest')
  // The prices are a large file: only an ordered or bought trade needs them.
  const prices = useLoadPrices(trades?.some(active) ?? false)
  const now = useNow(ADVICE_CHECK_MS)

  const list = latest.status === 'ready' ? latest.value : null
  const ticks = useMemo(
    () =>
      list?.status === 'ready'
        ? new Map(list.value.rows.map((row) => [row.symbol, row.tick]))
        : null,
    [list],
  )

  /** Each trade with every split since its signal worked in. */
  const current = useMemo(() => {
    if (!trades || !ticks || prices.status !== 'ready') return trades
    return trades.map((t) => {
      const row = prices.bySymbol.get(t.symbol)
      return row ? applySplits(t, row, ticks.get(t.symbol) ?? t.plan.tick) : t
    })
  }, [trades, ticks, prices])

  useEffect(() => {
    if (!trades || !current) return
    current.forEach((t, i) => {
      // A trade the split would break, such as 0 shares, stays as it was.
      if (t !== trades[i]) updateTrade(t.id, t).catch(() => undefined)
    })
  }, [trades, current])

  if (latest.status === 'error')
    return { status: 'error', message: 'The list could not be read.' }
  if (latest.status === 'loading' || !current) return { status: 'loading' }
  if (latest.value.status !== 'ready')
    return {
      status: 'error',
      message: 'The list could not be read, so there is no advice.',
    }
  const needsPrices = current.some(active)
  if (needsPrices && prices.status === 'loading') return { status: 'loading' }
  if (needsPrices && prices.status === 'error')
    return {
      status: 'error',
      message: 'Prices could not be loaded, so there is no advice now.',
    }
  const market = latest.value.value.markets.NSE
  const bySymbol = prices.status === 'ready' ? prices.bySymbol : undefined
  return {
    status: 'ready',
    market,
    trades: current.map((trade) => {
      const prices = bySymbol?.get(trade.symbol)
      return { trade, advice: adviceFor(trade, market, prices, now), prices }
    }),
  }
}
