import { useParams } from 'react-router'
import { formatPercent } from '../../domain/format'
import { Loading } from '../../ui/Loading'
import { Screen } from '../../ui/Screen'
import { usePlans } from '../today/usePlans'

/** The list is beside the stock from 1024 px, so Back is needed only below that. */
const BACK = { back: '/', backClassName: 'lg:hidden' } as const

/** One stock: its chance against par. Task 5.10 adds the plan, chart and costs. */
export function StockScreen() {
  const { symbol = '' } = useParams()
  const state = usePlans()

  if (state.status !== 'ready')
    return (
      <Screen title={symbol} {...BACK}>
        {state.status === 'loading' ? (
          <Loading />
        ) : (
          <p className="text-danger">{state.message}</p>
        )}
      </Screen>
    )

  const view = state.plans.find((plan) => plan.row.symbol === symbol)
  if (!view)
    return (
      <Screen title={symbol} {...BACK}>
        <p>{symbol} is not in today's list.</p>
      </Screen>
    )

  const { row, chance } = view
  return (
    <Screen title={row.name} {...BACK}>
      <p className="text-muted">
        {row.symbol} · {row.industry}
      </p>
      <p className="flex items-baseline gap-3">
        <span className="text-4xl font-bold tabular-nums">
          {formatPercent(chance.profit)}
        </span>
        <span className="text-muted tabular-nums">
          par is {formatPercent(chance.par)}
        </span>
      </p>
    </Screen>
  )
}
