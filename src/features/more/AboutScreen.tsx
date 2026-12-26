import { APP_VERSION } from '../../app/version'
import { Screen } from '../../ui/Screen'

/** The version, the warning, and the credit for borrowed code. */
export function AboutScreen() {
  return (
    <Screen title="About" back="/more">
      <section
        aria-labelledby="about-heading"
        className="flex flex-col gap-3 rounded-card bg-surface p-4"
      >
        <h2 id="about-heading" className="text-sm text-muted">
          Above Par
        </h2>
        <p className="text-lg font-semibold">Version {APP_VERSION}</p>
        <p className="font-semibold">Not investment advice.</p>
        <p className="text-muted">
          Above Par shows chances and exit plans for stocks on the NSE. It never
          places an order and never connects to a broker. Every decision, and
          every order, is yours.
        </p>
      </section>
      <section
        aria-labelledby="credits-heading"
        className="flex flex-col gap-2 rounded-card bg-surface p-4"
      >
        <h2 id="credits-heading" className="text-sm text-muted">
          Credits
        </h2>
        <p className="text-muted">
          Parts of the engine are adapted from day-trader-skill by Jake
          Schincariol, used under the MIT licence.
        </p>
      </section>
    </Screen>
  )
}
