import { EmptyState } from '../../ui/EmptyState'
import { Screen } from '../../ui/Screen'

/** A screen whose content arrives in a later phase of docs/PLAN.md. */
export function ComingSoonScreen({
  title,
  description,
  back,
}: {
  title: string
  description: string
  back?: string
}) {
  return (
    <Screen title={title} back={back}>
      <EmptyState title="Coming soon" description={description} />
    </Screen>
  )
}
