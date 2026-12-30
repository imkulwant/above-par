import { Outlet, useLocation } from 'react-router'
import { ErrorBoundary } from './ErrorBoundary'
import { tabFor } from './navigation'
import { Sidebar } from './Sidebar'
import { TabBar } from './TabBar'

/**
 * The frame of every screen: a sidebar from 1024 px, a tab bar below it, and
 * the scrolling content. Exactly one of the two navigations shows. Keying the
 * content on the path restarts the short fade-in on every navigation. Today's
 * addresses share one key instead: their layout keeps the list mounted while
 * a stock opens, fades in on its own, and from 1024 px fills the height so
 * the list and the stock scroll apart.
 */
export function AppShell() {
  const { pathname } = useLocation()
  const today = tabFor(pathname) === 'today'

  return (
    <div className="flex h-full flex-col lg:flex-row">
      <Sidebar className="hidden w-56 lg:flex" />
      <main className="px-safe min-h-0 min-w-0 flex-1 overflow-y-auto">
        <div
          key={today ? 'today' : pathname}
          className={today ? 'lg:h-full' : 'screen-enter'}
        >
          {/* A screen that fails leaves the navigation, so the others still open. */}
          <ErrorBoundary resetKey={pathname}>
            <Outlet />
          </ErrorBoundary>
        </div>
      </main>
      <TabBar className="lg:hidden" />
    </div>
  )
}
