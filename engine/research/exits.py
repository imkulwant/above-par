"""Two other exits, compared with swing-v1, and how far stop exits gap.

entry_stop: after a session whose high is at least fill + 2 ATR (+1R), the stop is the fill.
trail: the stop is the higher of the planned stop and the highest close since the entry session
minus 2 ATR. It never goes down.
Both watch from session 1, take effect from the next session, and sell from session 3.

Nothing here changes the rule. Run:
PYTHONPATH=engine engine/.venv/bin/python -m research.exits
Writes .research/exits.json and prints totals only."""

import json
import multiprocessing
import os
import sys
from collections.abc import Callable, Sequence

from swing.trade import FIRST_SALE, _locked, _price, _Sale
from swing.types import Bar, Outcome, Plan

VARIANTS = ('entry_stop', 'trail')
# The stop of a plan is C - 2 ATR and the limit C + 0.5 ATR, so the stop is
# limit - 2.5 ATR, within one tick.
STOP_BELOW_LIMIT = 2.5
FAR = 0.5  # ATR below the planned stop


def _entry_stop(plan: Plan, fill: float) -> Callable[[float, Bar], float]:
    def update(stop: float, bar: Bar) -> float:
        return max(stop, fill) if bar.high >= fill + 2 * plan.atr else stop
    return update


def _trail(plan: Plan, fill: float) -> Callable[[float, Bar], float]:
    highest = [float('-inf')]

    def update(stop: float, bar: Bar) -> float:
        highest[0] = max(highest[0], bar.close)
        return max(stop, highest[0] - 2 * plan.atr)
    return update


def _follow(plan: Plan, sessions: Sequence[Bar | None], variant: str | None) -> Outcome:
    """follow from swing.trade with a stop that may move after each session.
    With no variant it is follow itself, which a test checks on every rule case."""
    if not sessions:
        return Outcome('waiting', None, None, None, None, None, 0)
    first = _price(sessions[0])
    if first is None or _locked(first):
        return Outcome('not_filled', None, None, None, None, None, 1)
    if first.open <= plan.limit:
        fill = first.open
    elif first.low <= plan.limit:
        fill = plan.limit
    else:
        return Outcome('not_filled', None, None, None, None, None, 1)
    update = {None: None, 'entry_stop': _entry_stop, 'trail': _trail}[variant]
    update = update(plan, fill) if update else (lambda stop, bar: stop)

    def closed(price: float, bar: Bar, reason: str, n: int) -> Outcome:
        return Outcome('closed', fill, price, bar.date, reason, (price - fill) / (2 * plan.atr), n)

    stop = plan.stop
    waiting: _Sale | None = None
    for n, raw in enumerate(sessions, start=1):
        bar = _price(raw)
        if bar is None:
            if n >= plan.hold and waiting is None:
                waiting = _Sale('close', 'time')
            continue
        locked = _locked(bar)
        if waiting is not None and not locked:
            return closed(bar.open if waiting.at == 'open' else bar.close, bar, waiting.reason, n)
        if n >= FIRST_SALE and waiting is None:
            if locked:
                if bar.close <= stop:
                    waiting = _Sale('open', 'stop')
                elif bar.close >= plan.target:
                    waiting = _Sale('open', 'target')
            elif bar.open <= stop:
                return closed(bar.open, bar, 'stop', n)
            elif bar.open >= plan.target:
                return closed(bar.open, bar, 'target', n)
            elif bar.low <= stop:
                return closed(stop, bar, 'stop', n)
            elif bar.high >= plan.target:
                return closed(plan.target, bar, 'target', n)
        if n >= plan.hold:
            if locked:
                waiting = _Sale('open', waiting.reason if waiting else 'time')
            else:
                return closed(bar.close, bar, 'time', n)
        stop = update(stop, bar)
    return Outcome('open', fill, None, None, None, None, len(sessions))


def follow_variant(plan: Plan, sessions: Sequence[Bar | None], variant: str) -> Outcome:
    if variant not in VARIANTS:
        raise ValueError(f'unknown variant: {variant}')
    return _follow(plan, sessions, variant)


def gap_share(data, rows=None, hold: int = 20) -> float:
    """The share of stop exits more than half an ATR below the planned stop."""
    import numpy as np

    from research.dataset import HOLDS

    h = HOLDS.index(hold)
    rows = np.arange(len(data.day)) if rows is None else np.asarray(rows)
    rows = rows[data.label[rows, h] == 1]
    atr = data.atr[rows]
    exit_price = data.fill[rows, h] + data.r[rows, h] * 2 * atr
    stop = data.limit[rows] - STOP_BELOW_LIMIT * atr
    return float(np.mean(exit_price < stop - FAR * atr - 1e-9))


def _trades(symbol, quotes, sessions, first_year: int, last_year: int, holds: Sequence[int]) -> list[tuple]:
    """(day, hold, atr, fill, r of swing-v1, r of each variant) for every filled
    plan on the signal days of these years, planned exactly as in the dataset."""
    from research.dataset import EXTRA, tick_at
    from swing.prices import on_sessions
    from swing.setups import MIN_BARS
    from swing.trade import atr14, follow, make_plan

    bars = quotes.bars
    position = {day: k for k, day in enumerate(sessions)}
    out = []
    for i in range(MIN_BARS - 1, len(bars)):
        day = bars[i].date
        if not first_year <= int(day[:4]) <= last_year:
            continue
        k = position[day]
        atr = atr14(bars[i + 1 - MIN_BARS : i + 1])
        tick = tick_at(bars, i, sessions[k + 1])
        for hold in holds:
            if len(sessions) - 1 - k < hold:
                continue
            plan = make_plan(bars[i].close, atr, tick, hold)
            following = on_sessions(bars, sessions[k + 1 : k + 1 + hold + EXTRA])
            v1 = follow(plan, following)
            if v1.status != 'closed':
                continue
            variants = [_follow(plan, following, v) for v in VARIANTS]
            if any(v.status != 'closed' for v in variants):
                continue
            out.append((day, hold, atr, v1.fill, v1.r, *(v.r for v in variants)))
    return out


def measure(folder, holds=(20, 40), years=(2020, 2025)) -> dict:
    import numpy as np

    from research.dataset import read
    from research.download import load
    from research.walkforward import COST, cost_r, month_range

    quotes, _, sessions = load(folder)
    jobs = [(s, quotes[s], sessions, years[0], years[1], holds) for s in sorted(quotes)]
    with multiprocessing.get_context('spawn').Pool(os.cpu_count()) as pool:
        parts = pool.starmap(_trades, jobs, chunksize=1)
    trades = sorted((t for part in parts for t in part), key=lambda t: (t[0], t[1]))
    data, _ = read(folder / 'dataset.npz')
    in_years = np.flatnonzero((data.day >= f'{years[0]}') & (data.day < f'{years[1] + 1}'))
    result = {'costPerSide': COST, 'from': years[0], 'to': years[1], 'holds': {}}
    for hold in holds:
        mine = [t for t in trades if t[1] == hold]
        day = [t[0] for t in mine]
        atr = np.array([t[2] for t in mine])
        fill = np.array([t[3] for t in mine])
        costs = cost_r(fill, atr)
        r = {name: np.array([t[4 + j] for t in mine]) - costs for j, name in enumerate(('swing-v1', *VARIANTS))}
        rows = {'trades': len(mine)}
        for name, values in r.items():
            rows[name] = {'profit': float(np.mean(values > 0)), 'averageR': float(np.mean(values))}
            if name != 'swing-v1':
                diff = values - r['swing-v1']
                months = sorted({d[:7] for d in day})
                totals = [float(sum(x for d, x in zip(day, diff) if d[:7] == m)) for m in months]
                counts = [sum(1 for d in day if d[:7] == m) for m in months]
                low, high, se = month_range(months, totals, counts)
                rows[name]['difference'] = float(np.mean(diff))
                rows[name]['range'] = [low, high, se]
        rows['gapShare'] = gap_share(data, in_years, hold)
        result['holds'][str(hold)] = rows
    for name in VARIANTS:
        at20, at40 = result['holds'].get('20', {}).get(name), result['holds'].get('40', {}).get(name)
        result[name] = bool(at20 and at40 and at20['difference'] >= 0.02 and at20['range'][0] > 0 and at40['range'][0] > 0)
    return result


def main() -> int:
    from research.download import FOLDER

    result = measure(FOLDER)
    (FOLDER / 'exits.json').write_text(json.dumps(result, indent=2) + '\n')
    print(f'signal days {result["from"]} to {result["to"]}, costs {result["costPerSide"]}% per side')
    print('| Hold | Exit | Trades | Profit | Average R | Difference | 95% range |')
    for hold, rows in result['holds'].items():
        for name in ('swing-v1', *VARIANTS):
            row = rows[name]
            extra = (f' {row["difference"]:+.3f} | {row["range"][0]:+.3f} to {row["range"][1]:+.3f} |'
                     if 'difference' in row else ' | |')
            print(f'| {hold} | {name} | {rows["trades"]} | {row["profit"]:.1%} | {row["averageR"]:+.3f} |{extra}')
        print(f'stop exits more than half an ATR below the stop, {hold} sessions: {rows["gapShare"]:.1%}')
    for name in VARIANTS:
        print(f'{name} clearly better: {"yes" if result[name] else "no"}. The rule stays swing-v1 either way.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
