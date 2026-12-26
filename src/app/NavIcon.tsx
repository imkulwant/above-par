import type { ReactNode } from 'react'
import type { TabId } from './navigation'

const PATHS: Record<TabId, ReactNode> = {
  today: <path d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  trades: <path d="M7 20V4M3 8l4-4 4 4M17 4v16M13 16l4 4 4-4" />,
  portfolio: <path d="M4 8h16v11H4zM9 8V5h6v3" />,
  record: <path d="M5 21V11M12 21V4M19 21v-7" />,
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" />,
}

/** The line icon of a tab, drawn in the text colour. */
export function NavIcon({ id }: { id: TabId }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[id]}
    </svg>
  )
}
