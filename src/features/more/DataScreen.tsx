import { Screen } from '../../ui/Screen'
import { BackupSection } from '../settings/BackupSection'
import { StorageStatus } from '../settings/StorageStatus'
import { DataStatus } from './DataStatus'
import { LockSection } from './LockSection'

/** The published data, backup and restore, and the state of this device. */
export function DataScreen() {
  return (
    <Screen title="Data" back="/more">
      <DataStatus />
      <BackupSection />
      <StorageStatus />
      <LockSection />
    </Screen>
  )
}
