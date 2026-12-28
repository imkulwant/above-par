import { useState } from 'react'
import { useNavigate } from 'react-router'
import type { Hold } from '../../domain/contract'
import type { CostSettings } from '../../domain/costs'
import type { SettingValues } from '../../domain/types'
import {
  completeOnboarding,
  SETTING_DEFAULTS,
  setSetting,
} from '../../data/repositories/settings'
import { Button } from '../../ui/Button'
import { Choice } from '../../ui/Choice'
import { Screen } from '../../ui/Screen'
import { AccountForm } from '../settings/AccountForm'
import { CostForm } from '../settings/CostForm'
import { HOLD_OPTIONS } from '../settings/holds'

type Step =
  | { name: 'costs' }
  | { name: 'account'; costs: CostSettings }
  | {
      name: 'hold'
      costs: CostSettings
      account: NonNullable<SettingValues['account']>
      limits: SettingValues['limits']
    }

/** Three questions, asked once: costs, account and holding time. */
export function FirstUse({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState<Step>({ name: 'costs' })
  const [hold, setHold] = useState<Hold>(SETTING_DEFAULTS.hold)
  const navigate = useNavigate()

  if (step.name === 'costs') {
    return (
      <Screen title="What does your broker charge?">
        <CostForm
          initial={null}
          submitLabel="Continue"
          onSubmit={async (costs) => setStep({ name: 'account', costs })}
        />
      </Screen>
    )
  }
  if (step.name === 'account') {
    return (
      <Screen title="How much money do you trade with?">
        <AccountForm
          account={null}
          limits={SETTING_DEFAULTS.limits}
          submitLabel="Continue"
          onSubmit={async (account, limits) =>
            setStep({ name: 'hold', costs: step.costs, account, limits })
          }
        />
      </Screen>
    )
  }

  async function finish() {
    if (step.name !== 'hold') return
    await setSetting('limits', step.limits)
    await completeOnboarding({
      costs: { NSE: step.costs },
      account: step.account,
      hold,
    })
    onDone()
    await navigate('/')
  }

  return (
    <Screen title="How long do you want to hold?">
      <div className="flex max-w-xl flex-col gap-4">
        <p className="text-muted">
          The chances are for this holding time. You can change it on Today.
        </p>
        <Choice
          label="Holding time"
          options={HOLD_OPTIONS}
          value={hold}
          onChange={setHold}
        />
        <Button onClick={() => void finish()}>Done</Button>
      </div>
    </Screen>
  )
}
