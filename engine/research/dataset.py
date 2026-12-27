"""The dataset: one row per stock and signal day, with the model's inputs, the
plan and what the plan did for each holding time. Writes .research/dataset.npz.

Run: PYTHONPATH=engine engine/.venv/bin/python -m research.dataset

Prints only counts and totals over all stocks, never one stock's numbers."""

import json
import multiprocessing
import os
import sys
from pathlib import Path
from typing import NamedTuple

import numpy as np
from numpy import ndarray

from research.download import FOLDER, load
from swing.prices import Quotes, on_sessions
from swing.setups import INPUTS, MIN_BARS, inputs
from swing.ticks import entry_tick
from swing.trade import atr14, follow, make_plan

HOLDS = (5, 10, 20, 40, 60)
LABELS = ('target', 'stop', 'time')  # 0, 1, 2
NOT_FILLED = -1
NOT_KNOWN = -2
# Sessions after the last exit day that follow may still need, after a day without a price.
EXTRA = 5
# entry_tick looks for the last close before the month of entry: about 23 sessions back.
TICK_WINDOW = 60
# The check of Step 5, at 20 sessions.
PROBE_COST = 0.1112
PROBE_PROFIT = 0.468
PROBE_LIMIT = 0.005


class Data(NamedTuple):
    symbol: ndarray
    day: ndarray  # one row per stock and signal day, sorted by day, then symbol
    x: ndarray  # float64, the columns of INPUTS
    limit: ndarray
    atr: ndarray
    label: ndarray  # one column per holding time. -1 not filled, -2 not known yet
    r: ndarray
    fill: ndarray


def tick_at(bars, i: int, entry: str) -> float:
    try:
        return entry_tick(bars[max(i + 1 - TICK_WINDOW, 0) : i + 1], entry)
    except ValueError:
        return entry_tick(bars[: i + 1], entry)


def rows_for(symbol: str, quotes: Quotes, index_closes, sessions) -> list[tuple]:
    """(symbol, day, inputs, limit, atr, labels, rs, fills) for each session on
    which the stock has a price, at least 200 bars up to that day, and a session
    after it. Inputs and plan see only bars up to the signal day."""
    bars = quotes.bars
    position = {day: k for k, day in enumerate(sessions)}
    rows = []
    for i in range(MIN_BARS - 1, len(bars)):
        day = bars[i].date
        k = position[day]
        if k + 1 >= len(sessions):
            break
        known = bars[i + 1 - MIN_BARS : i + 1]
        values = inputs(known, index_closes[k + 1 - MIN_BARS : k + 1])
        atr = atr14(known)
        tick = tick_at(bars, i, sessions[k + 1])
        labels, rs, fills = [], [], []
        for hold in HOLDS:
            plan = make_plan(bars[i].close, atr, tick, hold)
            outcome = follow(plan, on_sessions(bars, sessions[k + 1 : k + 1 + hold + EXTRA]))
            if len(sessions) - 1 - k < hold or outcome.status not in ('closed', 'not_filled'):
                labels.append(NOT_KNOWN)
                rs.append(float('nan'))
                fills.append(float('nan'))
            elif outcome.status == 'not_filled':
                labels.append(NOT_FILLED)
                rs.append(float('nan'))
                fills.append(float('nan'))
            else:
                labels.append(LABELS.index(outcome.reason))
                rs.append(outcome.r)
                fills.append(outcome.fill)
        rows.append((symbol, day, tuple(values[name] for name in INPUTS), plan.limit, atr,
                     tuple(labels), tuple(rs), tuple(fills)))
    return rows


def build(folder: Path) -> Data:
    """All rows of the cache, one process per core, sorted at the end so the
    order never depends on timing."""
    quotes, index_closes, sessions = load(folder)
    jobs = [(symbol, quotes[symbol], index_closes, sessions) for symbol in sorted(quotes)]
    with multiprocessing.get_context('spawn').Pool(os.cpu_count()) as pool:
        parts = pool.starmap(rows_for, jobs, chunksize=1)
    rows = [row for part in parts for row in part]
    rows.sort(key=lambda row: (row[1], row[0]))
    return Data(
        symbol=np.array([row[0] for row in rows], dtype=str),
        day=np.array([row[1] for row in rows], dtype=str),
        x=np.array([row[2] for row in rows], dtype=np.float64).reshape(len(rows), len(INPUTS)),
        limit=np.array([row[3] for row in rows], dtype=np.float64),
        atr=np.array([row[4] for row in rows], dtype=np.float64),
        label=np.array([row[5] for row in rows], dtype=np.int8).reshape(len(rows), len(HOLDS)),
        r=np.array([row[6] for row in rows], dtype=np.float64).reshape(len(rows), len(HOLDS)),
        fill=np.array([row[7] for row in rows], dtype=np.float64).reshape(len(rows), len(HOLDS)),
    )


def save(data: Data, path: Path, fingerprint: str) -> None:
    temporary = path.with_name(path.name + '.tmp.npz')
    np.savez(temporary, fingerprint=np.array(fingerprint), **data._asdict())
    os.replace(temporary, path)


def read(path: Path) -> tuple[Data, str]:
    with np.load(path) as stored:
        return Data(*(stored[name] for name in Data._fields)), str(stored['fingerprint'])


def summary(data: Data, cost: float = PROBE_COST) -> list[tuple]:
    """For each holding time: target, stop and last-day shares, profit rate and
    average R after costs, and the share not filled. All stocks, all years."""
    out = []
    for h, hold in enumerate(HOLDS):
        label, r, fill = data.label[:, h], data.r[:, h], data.fill[:, h]
        known = label >= 0
        cost_r = cost / 100 * fill[known] / data.atr[known]
        after = r[known] - cost_r
        shares = [float(np.mean(label[known] == k)) for k in range(len(LABELS))]
        decided = label >= NOT_FILLED
        out.append((hold, *shares, float(np.mean(after > 0)), float(np.mean(after)),
                    float(np.mean(label[decided] == NOT_FILLED))))
    return out


def main() -> int:
    manifest = json.loads((FOLDER / 'manifest.json').read_text())
    data = build(FOLDER)
    save(data, FOLDER / 'dataset.npz', manifest['fingerprint'])
    print(f'{len(data.symbol)} rows, {len(set(data.symbol))} stocks, {data.day[0]} to {data.day[-1]}')
    print(f'costs {PROBE_COST}% per side, all years, all stocks')
    print('| Hold | Target | Stop | Last day | Profit | Average R | Not filled |')
    rows = summary(data)
    for hold, target, stop, time, profit, average, not_filled in rows:
        print(f'| {hold} | {target:.1%} | {stop:.1%} | {time:.1%} | {profit:.1%} | {average:+.3f} | {not_filled:.2%} |')
    profit = next(row[4] for row in rows if row[0] == 20)
    ok = abs(profit - PROBE_PROFIT) <= PROBE_LIMIT
    print(f'{"PASS" if ok else "FAIL"} profit rate at 20 sessions {profit:.1%}, expected {PROBE_PROFIT:.1%} within 0.5 points')
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
