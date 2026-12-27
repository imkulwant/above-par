import { useEffect, useState } from 'react'
import { Outlet } from 'react-router'
import { dataClient } from '../../data/dataFiles/client'
import { Loading } from '../../ui/Loading'
import { UnlockScreen } from './UnlockScreen'

type Access = 'checking' | 'open' | 'no_key' | 'passphrase_changed'

/**
 * Stands in front of the screens that show data. More and its pages stay
 * outside, so a backup and the settings work while the device is locked.
 */
export function UnlockGate() {
  const [access, setAccess] = useState<Access>('checking')

  useEffect(() => {
    let cancelled = false
    dataClient.access().then(
      (result) => !cancelled && setAccess(result),
      () => !cancelled && setAccess('no_key'),
    )
    return () => {
      cancelled = true
    }
  }, [])

  if (access === 'checking') return <Loading />
  if (access === 'open') return <Outlet />
  return (
    <UnlockScreen
      changed={access === 'passphrase_changed'}
      onUnlocked={() => setAccess('open')}
    />
  )
}
