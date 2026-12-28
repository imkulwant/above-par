import { useEffect, useState } from 'react'
import { Outlet } from 'react-router'
import { getSetting } from '../../data/repositories/settings'
import { Loading } from '../../ui/Loading'
import { FirstUse } from './FirstUse'

/** Asks the first-use questions before any screen that needs costs. */
export function FirstUseGate() {
  const [state, setState] = useState<'checking' | 'done' | 'ask'>('checking')

  useEffect(() => {
    let cancelled = false
    getSetting('onboarded').then(
      (done) => !cancelled && setState(done ? 'done' : 'ask'),
      () => !cancelled && setState('ask'),
    )
    return () => {
      cancelled = true
    }
  }, [])

  if (state === 'checking') return <Loading />
  if (state === 'done') return <Outlet />
  return <FirstUse onDone={() => setState('done')} />
}
