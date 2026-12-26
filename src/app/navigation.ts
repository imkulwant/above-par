export type TabId = 'today' | 'trades' | 'portfolio' | 'record' | 'more'

/** The five places of the app, in the order the sidebar and tab bar show them. */
export const NAV_ITEMS: readonly { id: TabId; to: string; label: string }[] = [
  { id: 'today', to: '/', label: 'Today' },
  { id: 'trades', to: '/trades', label: 'Trades' },
  { id: 'portfolio', to: '/portfolio', label: 'Portfolio' },
  { id: 'record', to: '/record', label: 'Record' },
  { id: 'more', to: '/more', label: 'More' },
]

/** The first part of each address, and the tab it belongs to. */
const SECTIONS: Record<string, TabId> = {
  '': 'today',
  stock: 'today',
  watchlist: 'today',
  trades: 'trades',
  portfolio: 'portfolio',
  record: 'record',
  more: 'more',
}

/**
 * The tab an address belongs to, or null for an unknown one. A stock opens
 * from Today, so `/stock/ALFA` marks Today, which a NavLink would not.
 */
export function tabFor(pathname: string): TabId | null {
  const first = pathname.split('/')[1] ?? ''
  if (first === '' && pathname.replace(/\/+$/, '') !== '') return null
  return Object.hasOwn(SECTIONS, first) ? (SECTIONS[first] ?? null) : null
}
