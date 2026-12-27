"""Checks the updated chances against what really happened: every 60th signal
day from 2020 to 2025 for each stock, 20 sessions, and trades still open after
5, 10 and 15 sessions. Each is replayed 500 times with only the bars up to that
session, and the chance of r > 0 is compared with the outcome, in tenths.

Run: PYTHONPATH=engine engine/.venv/bin/python -m research.check_replay
Writes .research/check_replay.json and prints totals only."""

import json
import multiprocessing
import os
import sys

HOLD = 20
EVERY = 60
AFTER = (5, 10, 15)
RUNS = 500
YEARS = (2020, 2025)
LIMIT = 0.05


def chance_above_zero(odds: dict) -> float:
    """target + time × the share of last-day results above 0, as in the app."""
    import numpy as np

    from research.methods import Rates, profit_chance

    rates = Rates(np.array([odds['target']]), np.array([odds['stop']]), np.array([odds['time']]),
                  np.array([odds['timeQ']]), np.array([odds['avgR']]))
    return float(profit_chance(rates, np.zeros(1))[0])


def _checks(symbol, quotes, sessions) -> list[tuple]:
    """(day, after, predicted, won) for each check of one stock."""
    from research.dataset import EXTRA, tick_at
    from swing.prices import on_sessions
    from swing.replay import replay
    from swing.setups import MIN_BARS
    from swing.trade import atr14, follow, make_plan

    bars = quotes.bars
    position = {day: k for k, day in enumerate(sessions)}
    out = []
    for i in range(MIN_BARS - 1, len(bars), EVERY):
        day = bars[i].date
        k = position[day]
        if not YEARS[0] <= int(day[:4]) <= YEARS[1] or len(sessions) - 1 - k < HOLD:
            continue
        atr = atr14(bars[i + 1 - MIN_BARS : i + 1])
        plan = make_plan(bars[i].close, atr, tick_at(bars, i, sessions[k + 1]), HOLD)
        following = on_sessions(bars, sessions[k + 1 : k + 1 + HOLD + EXTRA])
        outcome = follow(plan, following)
        if outcome.status != 'closed':
            continue
        for after in AFTER:
            if outcome.session <= after:
                continue
            last = sessions[k + after]
            history = [bar for bar in bars[max(i - 300, 0) : i + after + 1] if bar.date <= last]
            key = f'{sessions[k + 1]}-{symbol}-{HOLD}|{last}'
            odds = replay(plan, outcome.fill, following[:after], history, key, runs=RUNS)
            out.append((day, after, chance_above_zero(odds), outcome.r > 0))
    return out


def measure(folder) -> dict:
    import numpy as np

    from research.download import load
    from research.walkforward import tenths

    quotes, _, sessions = load(folder)
    jobs = [(symbol, quotes[symbol], sessions) for symbol in sorted(quotes)]
    with multiprocessing.get_context('spawn').Pool(os.cpu_count()) as pool:
        parts = pool.starmap(_checks, jobs, chunksize=1)
    checks = sorted((c for part in parts for c in part), key=lambda c: (c[0], c[1]))
    predicted = np.array([c[2] for c in checks])
    won = np.array([c[3] for c in checks])
    groups = tenths(predicted, won)
    return {'checks': len(checks), 'runs': RUNS, 'from': YEARS[0], 'to': YEARS[1], 'tenths': groups,
            'withinFivePoints': all(abs(p - a) <= LIMIT for _, p, a in groups),
            'byAfter': {str(a): int(sum(1 for c in checks if c[1] == a)) for a in AFTER}}


def main() -> int:
    from research.download import FOLDER

    result = measure(FOLDER)
    (FOLDER / 'check_replay.json').write_text(json.dumps(result, indent=2) + '\n')
    print(f'{result["checks"]} checks of open trades, {YEARS[0]} to {YEARS[1]}, {RUNS} runs each')
    print('| Tenth | Trades | Predicted | Actual |')
    for n, (count, p, a) in enumerate(result['tenths'], start=1):
        print(f'| {n} | {count} | {p:.1%} | {a:.1%} |')
    print(f'{"PASS" if result["withinFivePoints"] else "FAIL"} every tenth within 5 points')
    return 0 if result['withinFivePoints'] else 1


if __name__ == '__main__':
    sys.exit(main())
