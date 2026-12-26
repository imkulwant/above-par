import { Link, useLocation } from 'react-router'
import { NavIcon } from './NavIcon'
import { NAV_ITEMS, tabFor } from './navigation'

/** The navigation from 1024 px: a column along the left edge. */
export function Sidebar({ className = '' }: { className?: string }) {
  const current = tabFor(useLocation().pathname)

  return (
    <nav
      aria-label="Main"
      data-testid="sidebar"
      className={`pt-safe shrink-0 flex-col gap-1 border-r border-border bg-surface px-3 pb-4 ${className}`}
    >
      <p className="px-3 pt-4 pb-3 text-lg font-bold">Above Par</p>
      {NAV_ITEMS.map((item) => {
        const active = item.id === current
        return (
          <Link
            key={item.id}
            to={item.to}
            aria-current={active ? 'page' : undefined}
            className={`tap-target flex items-center gap-3 rounded-control px-3 font-medium ${
              active
                ? 'bg-surface-2 text-accent-fg'
                : 'text-muted active:bg-surface-2'
            }`}
          >
            <NavIcon id={item.id} />
            {item.label}
          </Link>
        )
      })}
    </nav>
  )
}
