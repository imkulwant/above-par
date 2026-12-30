import { Link, Route, Routes } from 'react-router'
import { AboutScreen } from '../features/more/AboutScreen'
import { DataScreen } from '../features/more/DataScreen'
import { MoreScreen } from '../features/more/MoreScreen'
import { ComingSoonScreen } from '../features/placeholder/ComingSoonScreen'
import { FirstUseGate } from '../features/onboarding/FirstUseGate'
import { AccountScreen } from '../features/settings/AccountScreen'
import { CostsScreen } from '../features/settings/CostsScreen'
import { StockScreen } from '../features/stock/StockScreen'
import { NoStockChosen, TodayLayout } from '../features/today/TodayLayout'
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

// Later phases replace the placeholders and add the trade addresses.
export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        {/* The screens with data wait for the passphrase. More does not. */}
        <Route element={<UnlockGate />}>
          <Route element={<FirstUseGate />}>
            {/* The list, with a stock beside it from 1024 px. */}
            <Route element={<TodayLayout />}>
              <Route index element={<NoStockChosen />} />
              <Route path="watchlist" element={<NoStockChosen />} />
              <Route path="stock/:symbol" element={<StockScreen />} />
            </Route>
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
        </Route>
        {/* First use comes before every screen that needs costs. Data and About stay open. */}
        <Route element={<FirstUseGate />}>
          <Route path="more" element={<MoreScreen />} />
          <Route path="more/costs" element={<CostsScreen />} />
          <Route path="more/account" element={<AccountScreen />} />
        </Route>
        <Route path="more/data" element={<DataScreen />} />
        <Route path="more/about" element={<AboutScreen />} />
        <Route path="*" element={<NotFoundScreen />} />
      </Route>
    </Routes>
  )
}
