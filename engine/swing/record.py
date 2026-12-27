"""The track record: every evening the top 10 for each holding time is
recorded as plans, which later evenings follow to their end."""

import math
from collections.abc import Mapping, Sequence

from .trade import follow
from .types import Bar, Outcome, Plan

SIDE_COST = 0.0015
TOP = 10
HOLDS = (5, 10, 20, 40, 60)
DECIMALS = 4
FINAL = ('closed', 'not_filled', 'void')
OUTCOME_KEYS = ('fill', 'exit', 'exitDate', 'exitReason', 'r', 'session')


def cost_r(limit: float, atr: float) -> float:
    """A purchase and a sale at 0.15% each, in R (2 ATR)."""
    return 2 * SIDE_COST * limit / (2 * atr)


def share_above(time_q: Sequence[float], x: float) -> float:
    """The share of last-day results above x, read from the 11 points with
    straight lines between them: 1 below the lowest point, 0 from the highest on."""
    if x < time_q[0]:
        return 1.0
    if x >= time_q[-1]:
        return 0.0
    for k in range(10):
        low, high = time_q[k], time_q[k + 1]
        if low <= x < high:
            return 1.0 - (k + (x - low) / (high - low)) / 10
    return 0.0


def profit_chance(odds: Mapping, cost: float) -> float:
    """The same formula as chanceOf in the app."""
    return odds['target'] + odds['time'] * share_above(odds['timeQ'], cost)


def plan_id(entry_date: str, symbol: str, hold: int) -> str:
    return f'{entry_date}-{symbol}-{hold}'


def pick(rows: list[dict], par: dict[str, dict], signal_date: str, entry_date: str) -> list[dict]:
    """The best 10 rows for each holding time, as waiting plans. Ranked by the
    chance of a profit after costs, then by average result after costs, then by
    symbol. A row with an old price is never picked."""
    plans = []
    fresh = [row for row in rows if 'oldSignalDate' not in row]
    for hold in HOLDS:
        key = str(hold)
        scored = []
        for row in fresh:
            cost = cost_r(row['limit'], row['atr'])
            odds = row['odds'][key]
            scored.append((-profit_chance(odds, cost), -(odds['avgR'] - cost), row['symbol'], row, cost))
        scored.sort(key=lambda s: s[:3])
        for rank, (chance, _, symbol, row, cost) in enumerate(scored[:TOP], start=1):
            plans.append({
                'id': plan_id(entry_date, symbol, hold),
                'symbol': symbol,
                'exchange': 'NSE',
                'signalDate': signal_date,
                'entryDate': entry_date,
                'hold': hold,
                'rank': rank,
                'limit': row['limit'],
                'stop': row['stop'],
                'target': row['target'],
                'profit': round(-chance, DECIMALS),
                'par': round(profit_chance(par[key], cost), DECIMALS),
                'status': 'waiting',
            })
    return plans


def _without_outcome(plan: dict) -> dict:
    return {k: v for k, v in plan.items() if k not in OUTCOME_KEYS}


def update_plan(plan: dict, bars: dict[str, Bar], sessions: Sequence[str], splits: Sequence[tuple[str, float]],
                breaks: Sequence[tuple[str, str | None]]) -> dict:
    """Follows a recorded plan with tonight's bars. sessions are the sessions
    up to tonight. A final plan is returned unchanged, and nothing ever changes
    its id, rank, prices or chances."""
    if plan['status'] in FINAL:
        return plan
    ratio = math.prod(r for day, r in splits if day > plan['signalDate'])
    atr = (plan['target'] - plan['stop']) / 5
    rule = Plan(plan['limit'] / ratio, plan['stop'] / ratio, plan['target'] / ratio, atr / ratio, plan['hold'])
    days = [d for d in sessions if d >= plan['entryDate']]
    outcome = follow(rule, [bars.get(d) for d in days])
    last = outcome.exit_date if outcome.status == 'closed' else (days[-1] if days else plan['signalDate'])
    found = [kind for day, kind in breaks if plan['signalDate'] < day <= last]
    base = _without_outcome(plan)
    if 'cut' in found:
        return {**base, 'status': 'void'}
    if None in found:
        return {**base, 'status': 'paused'}
    out = {**base, 'status': outcome.status}
    if outcome.status == 'waiting':
        return out
    out['session'] = outcome.session
    if outcome.fill is not None:
        out['fill'] = round(outcome.fill * ratio, 2)
    if outcome.status == 'closed':
        out['exit'] = round(outcome.exit * ratio, 2)
        out['exitDate'] = outcome.exit_date
        out['exitReason'] = outcome.reason
        out['r'] = round(outcome.r, DECIMALS)
    return {k: out[k] for k in (*base, 'status', *OUTCOME_KEYS) if k in out}


def day_average(outcomes: Sequence[tuple[Outcome, float]]) -> dict | None:
    """The average result after costs and the profit rate of the closed trades
    of one signal day. None when no trade closed."""
    after = [o.r - cost for o, cost in outcomes if o.status == 'closed']
    if not after:
        return None
    return {'averageR': sum(after) / len(after), 'profitRate': sum(1 for a in after if a > 0) / len(after)}


def month_of(signal_date: str) -> str:
    return f'record-{signal_date[:7]}'
