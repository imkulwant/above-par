import { Screen } from '../../ui/Screen'
import { BackupSection } from '../settings/BackupSection'
import { ExportTrades } from '../settings/ExportTrades'
import { StorageStatus } from '../settings/StorageStatus'
import { DataStatus } from './DataStatus'
import { LockSection } from './LockSection'

/** The published data, backup, restore and export, and the state of this device. */
export function DataScreen() {
  return (
    <Screen title="Data" back="/more">
      <DataStatus />
      <BackupSection />
      <ExportTrades />
      <StorageStatus />
      <LockSection />
    </Screen>
  )
}
