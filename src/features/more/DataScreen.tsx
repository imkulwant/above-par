import { Screen } from '../../ui/Screen'
import { BackupSection } from '../settings/BackupSection'
import { StorageStatus } from '../settings/StorageStatus'

/** Backup, restore and the state of this device's storage. */
export function DataScreen() {
  return (
    <Screen title="Data" back="/more">
      <BackupSection />
      <StorageStatus />
    </Screen>
  )
}
