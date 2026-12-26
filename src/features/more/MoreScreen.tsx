import { Link } from 'react-router'
import { Screen } from '../../ui/Screen'
import { AppearanceSection } from '../settings/AppearanceSection'
import { UpdateBanner } from '../updates/UpdateBanner'

const PAGES = [
  { to: '/more/costs', label: 'Costs', about: 'Broker charges and taxes' },
  { to: '/more/account', label: 'Account', about: 'Account size and limits' },
  { to: '/more/data', label: 'Data', about: 'Backup and storage' },
  { to: '/more/about', label: 'About', about: 'Version and credits' },
]

/** Settings and everything else that is not a daily screen. */
export function MoreScreen() {
  return (
    <Screen title="More">
      <UpdateBanner />
      <nav aria-label="Settings">
        <ul className="flex flex-col overflow-hidden rounded-card bg-surface">
          {PAGES.map((page) => (
            <li key={page.to} className="border-b border-border last:border-0">
              <Link
                to={page.to}
                aria-describedby={`${page.label}-about`}
                className="tap-target flex items-center gap-3 px-4 py-3 active:bg-surface-2"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-semibold">{page.label}</span>
                  <span
                    id={`${page.label}-about`}
                    className="text-sm text-muted"
                  >
                    {page.about}
                  </span>
                </span>
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className="text-muted"
                >
                  <path d="M9 18l6-6-6-6" />
                </svg>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <AppearanceSection />
    </Screen>
  )
}
