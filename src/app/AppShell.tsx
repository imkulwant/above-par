import { Outlet, useLocation } from 'react-router'
import { Sidebar } from './Sidebar'
import { TabBar } from './TabBar'

/**
 * The frame of every screen: a sidebar from 1024 px, a tab bar below it, and
 * the scrolling content. Exactly one of the two navigations shows. Keying the
 * content on the path restarts the short fade-in on every navigation.
 */
export function AppShell() {
  const { pathname } = useLocation()

  return (
    <div className="flex h-full flex-col lg:flex-row">
      <Sidebar className="hidden w-56 lg:flex" />
      <main className="px-safe min-h-0 min-w-0 flex-1 overflow-y-auto">
        <div key={pathname} className="screen-enter">
          <Outlet />
        </div>
      </main>
      <TabBar className="lg:hidden" />
    </div>
  )
}
