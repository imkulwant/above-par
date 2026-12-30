import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { Outlet, useLocation, useMatch } from 'react-router'
import { TodayScreen } from './TodayScreen'
import { PlansContext, useLoadPlans } from './usePlans'
import { PricesContext, useLoadPrices } from './usePrices'

/**
 * Below 1024 px the whole page scrolls, and the list and a stock are two
 * screens. A stock then opens at its top, and the list comes back where it
 * was left.
 */
function useListScroll(
  root: RefObject<HTMLElement | null>,
  symbol: string | null,
) {
  const listTop = useRef(0)
  const stockOpen = useRef(symbol !== null)

  useEffect(() => {
    const page = root.current?.closest('main')
    if (!page) return
    const remember = () => {
      if (!stockOpen.current) listTop.current = page.scrollTop
    }
    page.addEventListener('scroll', remember, { passive: true })
    return () => page.removeEventListener('scroll', remember)
  }, [root])

  useLayoutEffect(() => {
    stockOpen.current = symbol !== null
    const page = root.current?.closest('main')
    if (page) page.scrollTop = symbol === null ? listTop.current : 0
  }, [root, symbol])
}

/**
 * Today and Stock. From 1024 px the list stays on the left and a stock opens
 * on the right, each scrolling on its own. Below that only one shows. The
 * list stays mounted either way, so its search and "Show all" are kept.
 */
export function TodayLayout() {
  const plans = useLoadPlans()
  const prices = useLoadPrices(plans.status === 'ready')
  const symbol = useMatch('/stock/:symbol')?.params.symbol ?? null
  const { pathname } = useLocation()
  const root = useRef<HTMLDivElement>(null)
  useListScroll(root, symbol)

  return (
    <PlansContext value={plans}>
      <PricesContext value={prices}>
        <div ref={root} className="lg:flex lg:h-full">
          <div
            className={`screen-enter lg:block lg:w-[26rem] lg:shrink-0 lg:overflow-y-auto lg:border-r lg:border-border ${
              symbol ? 'hidden' : ''
            }`}
          >
            <TodayScreen selected={symbol} />
          </div>
          {/* Keyed, so each stock starts at its top with the usual fade. */}
          <div
            key={pathname}
            className={`screen-enter min-w-0 lg:block lg:flex-1 lg:overflow-y-auto ${
              symbol ? '' : 'hidden'
            }`}
          >
            <Outlet />
          </div>
        </div>
      </PricesContext>
    </PlansContext>
  )
}

/** The right side from 1024 px before a stock is chosen. Below that it is hidden. */
export function NoStockChosen() {
  return (
    <div className="flex h-full items-center justify-center p-8 text-center text-muted">
      <p>Choose a stock to see its plan.</p>
    </div>
  )
}
