"""Makes engine/tests/fixtures/sim_prices.json.gz once: 12 invented stocks and an
index over 340 sessions, from a random walk. Never real prices.

Run as: PYTHONPATH=engine python3 -m tests.make_sim_fixture"""

import gzip
import json
import random
from pathlib import Path

from swing.calendar import Calendar

SYMBOLS = ('ALFA', 'BETA', 'GAMA', 'DELTA', 'EPSI', 'ZETA', 'ETA', 'THETA', 'IOTA', 'KAPPA', 'LAMDA', 'MU')
COUNT = 340
LAST = '2027-06-30'
RUNS = 90
# GAMA splits 2 for 1 and DELTA has no bar on one day, both in the last 90 sessions.
SPLIT = ('GAMA', 50, 2.0)
MISSING = ('DELTA', 60)
GAP_SHARE = 0.06
FILE = Path(__file__).parent / 'fixtures' / 'sim_prices.json.gz'


def walk(rng: random.Random, count: int, start: float, volume: bool = True) -> list[list[float]]:
    bars, close = [], start
    for _ in range(count):
        if rng.random() < GAP_SHARE:
            o = close * (1 + rng.uniform(0.025, 0.06))      # gaps above the limit, so some plans are not filled
        else:
            o = close * (1 + rng.uniform(-0.01, 0.01))
        c = o * (1 + rng.uniform(-0.03, 0.031))
        h = max(o, c) * (1 + rng.uniform(0, 0.015))
        low = min(o, c) * (1 - rng.uniform(0, 0.015))
        bars.append([round(o, 2), round(h, 2), round(low, 2), round(c, 2), rng.randint(10_000, 90_000) if volume else 0])
        close = c
    return bars


def make() -> dict:
    rng = random.Random(7)
    sessions = Calendar.load().between('2025-06-01', LAST)[-COUNT:]
    first_run = COUNT - RUNS
    index = walk(rng, COUNT, 20000.0, volume=False)
    stocks = {}
    for i, symbol in enumerate(SYMBOLS):
        bars = walk(rng, COUNT, 150.0 + 60 * i)
        splits = []
        if symbol == SPLIT[0]:
            k, ratio = first_run + SPLIT[1], SPLIT[2]
            splits = [[sessions[k], ratio]]
            # Real prices after the split are in new shares.
            bars = [b if j < k else [round(x / ratio, 2) for x in b[:4]] + [int(b[4] * ratio)]
                    for j, b in enumerate(bars)]
        if symbol == MISSING[0]:
            bars[first_run + MISSING[1]] = None
        stocks[symbol] = {'bars': bars, 'splits': splits}
    return {'sessions': sessions, 'firstRun': first_run, 'index': index, 'stocks': stocks}


def main() -> None:
    text = json.dumps(make(), separators=(',', ':')).encode()
    FILE.write_bytes(gzip.compress(text, mtime=0))
    print(f'wrote {FILE.name}')


if __name__ == '__main__':
    main()
