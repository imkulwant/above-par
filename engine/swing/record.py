"""The track record: every evening the top 10 for each holding time is
recorded as plans, which later evenings follow to their end."""

from collections.abc import Mapping, Sequence

SIDE_COST = 0.0015
TOP = 10
HOLDS = (5, 10, 20, 40, 60)
DECIMALS = 4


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
