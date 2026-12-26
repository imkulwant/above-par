import { Link, useLocation } from 'react-router'
import { NavIcon } from './NavIcon'
import { NAV_ITEMS, tabFor } from './navigation'

/** The navigation below 1024 px: a bar along the bottom edge. */
export function TabBar({ className = '' }: { className?: string }) {
  const current = tabFor(useLocation().pathname)

  return (
    <nav
      aria-label="Main"
      data-testid="tab-bar"
      className={`pb-safe-tight px-safe flex border-t border-border bg-surface ${className}`}
    >
      {NAV_ITEMS.map((item) => {
        const active = item.id === current
        return (
          <Link
            key={item.id}
            to={item.to}
            aria-current={active ? 'page' : undefined}
            className={`tap-target flex flex-1 flex-col items-center gap-0.5 py-2 text-xs font-medium ${
              active ? 'text-accent-fg' : 'text-muted'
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
