import { createContext, use, useEffect, useState } from 'react'
import { dataClient } from '../../data/dataFiles/client'
import type { PriceRow } from '../../domain/contract'

export type PricesState =
  | { status: 'loading' }
  | { status: 'ready'; bySymbol: ReadonlyMap<string, PriceRow> }
  | { status: 'error' }

/** Filled by the Today layout, which loads the prices once, after the list. */
export const PricesContext = createContext<PricesState>({ status: 'loading' })

export function usePrices(): PricesState {
  return use(PricesContext)
}

/**
 * Loads the prices once `start` is true. They are a large file, so they wait
 * until the list has shown: the plan never waits for the chart.
 */
export function useLoadPrices(start: boolean): PricesState {
  const [state, setState] = useState<PricesState>({ status: 'loading' })

  useEffect(() => {
    if (!start) return
    let cancelled = false
    dataClient.prices().then(
      (result) => {
        if (cancelled) return
        setState(
          result.status === 'ready'
            ? {
                status: 'ready',
                bySymbol: new Map(
                  result.value.rows.map((row) => [row.symbol, row]),
                ),
              }
            : { status: 'error' },
        )
      },
      () => !cancelled && setState({ status: 'error' }),
    )
    return () => {
      cancelled = true
    }
  }, [start])

  return state
}
