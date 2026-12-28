import { useState } from 'react'
import { getSetting, setSetting } from '../../data/repositories/settings'
import { Loading } from '../../ui/Loading'
import { Screen } from '../../ui/Screen'
import { useAsync } from '../../ui/useAsync'
import { AccountForm } from './AccountForm'

/** The account size and the limits that decide the number of shares. */
export function AccountScreen() {
  const state = useAsync(
    async () => ({
      account: await getSetting('account'),
      limits: await getSetting('limits'),
    }),
    'account',
  )
  const [saved, setSaved] = useState(false)
  return (
    <Screen title="Account" back="/more">
      {state.status === 'loading' && <Loading />}
      {state.status === 'error' && (
        <p className="text-danger">The account could not be read.</p>
      )}
      {state.status === 'ready' && (
        <AccountForm
          account={state.value.account}
          limits={state.value.limits}
          submitLabel="Save"
          onSubmit={async (account, limits) => {
            setSaved(false)
            await setSetting('account', account)
            await setSetting('limits', limits)
            setSaved(true)
          }}
        />
      )}
      <p role="status" className="text-muted">
        {saved ? 'Saved.' : ''}
      </p>
    </Screen>
  )
}
