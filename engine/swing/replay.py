"""Updated chances for an open trade: the rest of the trade is replayed 2,000
times with the stock's own recent days, drawn at random. Standard library
only. src/domain/replay.ts follows the same algorithm to the letter, and
fixtures/replay/cases.json holds both languages to the same numbers.

The generator is FNV-1a (32 bit) for the seed and mulberry32 for the draws, so
the same key always gives the same odds."""

import math
from collections.abc import Callable, Sequence

from .trade import follow
from .types import Bar, Plan

RUNS = 2000
HISTORY = 250
EXTRA = 5
M = 0xFFFFFFFF


def seed_of(text: str) -> int:
    """FNV-1a, 32 bit, over the UTF-8 bytes."""
    h = 2166136261
    for byte in text.encode():
        h = ((h ^ byte) * 16777619) & M
    return h


def random_from(seed: int) -> Callable[[], float]:
    """mulberry32: numbers from 0 up to, but not including, 1."""
    a = seed & M

    def draw() -> float:
        nonlocal a
        a = (a + 0x6D2B79F5) & M
        t = a
        t = ((t ^ (t >> 15)) * (t | 1)) & M
        t ^= (t + (((t ^ (t >> 7)) * (t | 61)) & M)) & M
        return ((t ^ (t >> 14)) & M) / 4294967296

    return draw


def _percentile(values: Sequence[float], p: float) -> float:
    """Linear between the closest ranks, like numpy's default."""
    position = p / 100 * (len(values) - 1)
    low = math.floor(position)
    high = min(low + 1, len(values) - 1)
    return values[low] + (values[high] - values[low]) * (position - low)


def replay(plan: Plan, fill: float, sessions: Sequence[Bar | None], history: Sequence[Bar], key: str,
           runs: int = RUNS) -> dict:
    """The shape of Odds. sessions are the real sessions from the entry session
    on, history the real bars up to the last of them, oldest first. key is
    <planId>|<date of the last session>."""
    draw = random_from(seed_of(key))
    m = min(HISTORY, len(history) - 1)
    pairs = list(zip(history[-m - 1 : -1], history[-m:]))
    logs = [
        tuple(math.log(price / before.close) for price in (bar.open, bar.high, bar.low, bar.close))
        for before, bar in pairs
    ]
    drift = sum(entry[3] for entry in logs) / m
    steps = [tuple(value - drift for value in entry) for entry in logs]
    count = plan.hold + EXTRA - len(sessions)
    start = history[-1].close
    known = list(sessions)
    reasons, rs = [], []
    for _ in range(runs):
        p = start
        simulated = []
        for j in range(count):
            o, h, l, c = steps[math.floor(draw() * m)]
            bar = Bar(f'+{j + 1}', p * math.exp(o), p * math.exp(h), p * math.exp(l), p * math.exp(c), 1)
            simulated.append(bar)
            p = bar.close
        outcome = follow(plan, known + simulated, fill)
        if outcome.status == 'closed':
            reasons.append(outcome.reason)
            rs.append(outcome.r)
        else:
            last = next(bar for bar in reversed(known + simulated) if bar is not None)
            reasons.append('time')
            rs.append((last.close - fill) / (2 * plan.atr))
    timed = sorted(r for reason, r in zip(reasons, rs) if reason == 'time')
    won = sum(1 for r in rs if r > 0) / runs
    return {
        'target': reasons.count('target') / runs,
        'stop': reasons.count('stop') / runs,
        'time': reasons.count('time') / runs,
        'timeQ': [_percentile(timed, p) for p in range(0, 101, 10)] if timed else [0.0] * 11,
        'avgR': sum(rs) / runs,
        'se': math.sqrt(won * (1 - won) / runs),
    }
