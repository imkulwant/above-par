import { Link, Route, Routes } from 'react-router'
import { AboutScreen } from '../features/more/AboutScreen'
import { DataScreen } from '../features/more/DataScreen'
import { MoreScreen } from '../features/more/MoreScreen'
import { ComingSoonScreen } from '../features/placeholder/ComingSoonScreen'
import { UnlockGate } from '../features/unlock/UnlockGate'
import { EmptyState } from '../ui/EmptyState'
import { Screen } from '../ui/Screen'
import { AppShell } from './AppShell'

function NotFoundScreen() {
  return (
    <Screen title="Not found" back="/">
      <EmptyState
        title="There is nothing here"
        description="This address does not match a screen."
        action={
          <Link className="font-semibold text-accent-fg" to="/">
            Go to Today
          </Link>
        }
      />
    </Screen>
  )
}

// Later phases replace the placeholders and add the stock, watchlist and
// trade addresses.
export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        {/* The screens with data wait for the passphrase. More does not. */}
        <Route element={<UnlockGate />}>
          <Route
            index
            element={
              <ComingSoonScreen
                title="Today"
                description="The ranked list of today's chances arrives here."
              />
            }
          />
          <Route
            path="trades"
            element={
              <ComingSoonScreen
                title="Trades"
                description="Your paper and real trades, with their exit plans, arrive here."
              />
            }
          />
          <Route
            path="portfolio"
            element={
              <ComingSoonScreen
                title="Portfolio"
                description="Your holdings and their value arrive here."
              />
            }
          />
          <Route
            path="record"
            element={
              <ComingSoonScreen
                title="Track record"
                description="How earlier chances turned out arrives here."
              />
            }
          />
        </Route>
        <Route path="more" element={<MoreScreen />} />
        <Route
          path="more/costs"
          element={
            <ComingSoonScreen
              title="Costs"
              back="/more"
              description="Your broker's charges and the taxes on a trade arrive here."
            />
          }
        />
        <Route
          path="more/account"
          element={
            <ComingSoonScreen
              title="Account"
              back="/more"
              description="The size of your account and your limits arrive here."
            />
          }
        />
        <Route path="more/data" element={<DataScreen />} />
        <Route path="more/about" element={<AboutScreen />} />
        <Route path="*" element={<NotFoundScreen />} />
      </Route>
    </Routes>
  )
}
