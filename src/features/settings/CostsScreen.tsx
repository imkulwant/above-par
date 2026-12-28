import { useState } from 'react'
import { costDraftOf } from '../../domain/costs'
import { getSetting, setSetting } from '../../data/repositories/settings'
import { Loading } from '../../ui/Loading'
import { Screen } from '../../ui/Screen'
import { useAsync } from '../../ui/useAsync'
import { CostForm } from './CostForm'

/** The costs of NSE trades. Every chance is calculated with them. */
export function CostsScreen() {
  const state = useAsync(() => getSetting('costs'), 'costs')
  const [saved, setSaved] = useState(false)
  return (
    <Screen title="Costs" back="/more">
      {state.status === 'loading' && <Loading />}
      {state.status === 'error' && (
        <p className="text-danger">The costs could not be read.</p>
      )}
      {state.status === 'ready' && (
        <CostForm
          initial={state.value ? costDraftOf(state.value.NSE) : null}
          submitLabel="Save"
          onSubmit={async (costs) => {
            setSaved(false)
            await setSetting('costs', { NSE: costs })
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
