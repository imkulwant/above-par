import random
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import numpy as np

from research import dataset
from research.dataset import HOLDS, LABELS, build, rows_for
from swing.calendar import Calendar
from swing.prices import Quotes, on_sessions
from swing.setups import INPUTS
from swing.ticks import entry_tick
from swing.trade import atr14, follow, make_plan
from swing.types import Bar

SESSIONS = Calendar.load().between('2024-01-01', '2025-12-31')


def invented(count: int, symbol_seed: int = 5, missing=()) -> tuple[Quotes, list[float], list[str]]:
    """count sessions of an invented stock, and an invented index."""
    rng = random.Random(symbol_seed)
    sessions = SESSIONS[:count]
    bars, close = [], 500.0
    for i, day in enumerate(sessions):
        o = round(close * (1 + rng.uniform(-0.01, 0.01)), 2)
        c = round(o * (1 + rng.uniform(-0.03, 0.03)), 2)
        h = round(max(o, c) * (1 + rng.uniform(0, 0.015)), 2)
        l = round(min(o, c) * (1 - rng.uniform(0, 0.015)), 2)
        close = c
        if i not in missing:
            bars.append(Bar(day, o, h, l, c, rng.randint(1000, 5000)))
    index = [round(20000 * (1 + 0.0004 * i + 0.01 * rng.uniform(-1, 1)), 2) for i in range(count)]
    return Quotes(bars, [], []), index, sessions


class RowsTest(unittest.TestCase):
    def test_inputs_and_plans_do_not_know_the_future(self):
        quotes, index, sessions = invented(300)
        before = rows_for('ALFA', quotes, index, sessions)
        for cut in (210, 250, 290):
            changed = quotes._replace(bars=quotes.bars[:cut] + [b._replace(open=b.open * 3, high=b.high * 3, low=b.low * 3,
                                      close=b.close * 3, volume=7) for b in quotes.bars[cut:]])
            other = index[:cut] + [v * 2 for v in index[cut:]]
            after = rows_for('ALFA', changed, other, sessions)
            for a, b in zip(before, after):
                if a[1] < sessions[cut]:
                    self.assertEqual(a[:5], b[:5])                     # symbol, day, inputs, limit, atr
                    self.assertTrue(all(isinstance(v, float) for v in a[2]))

    def test_rows_and_unknown_labels(self):
        quotes, index, sessions = invented(300)
        rows = rows_for('ALFA', quotes, index, sessions)
        self.assertEqual(len(rows), 100)
        self.assertEqual([r[1] for r in rows], sessions[199:299])
        self.assertEqual(len(rows[0][2]), len(INPUTS))
        twenty = HOLDS.index(20)
        self.assertEqual([r[5][twenty] for r in rows[-19:]], [-2] * 19)
        self.assertNotIn(-2, [r[5][twenty] for r in rows[:-19]])
        self.assertTrue(all(np.isnan(r[6][twenty]) and np.isnan(r[7][twenty]) for r in rows[-19:]))

    def test_a_missing_price_in_the_entry_session_is_not_filled(self):
        quotes, index, sessions = invented(300, missing={250})
        row = next(r for r in rows_for('ALFA', quotes, index, sessions) if r[1] == sessions[249])
        self.assertEqual(row[5][HOLDS.index(5)], -1)
        self.assertTrue(np.isnan(row[7][HOLDS.index(5)]))

    def test_labels_equal_a_direct_call_to_follow(self):
        quotes, index, sessions = invented(300, symbol_seed=9)
        rows = rows_for('ALFA', quotes, index, sessions)
        bars = quotes.bars
        for row in rows[:100:10]:
            i = next(k for k, b in enumerate(bars) if b.date == row[1])
            k = sessions.index(row[1])
            for h, hold in enumerate(HOLDS):
                plan = make_plan(bars[i].close, atr14(bars[: i + 1]), entry_tick(bars[: i + 1], sessions[k + 1]), hold)
                self.assertEqual((row[3], row[4]), (plan.limit, plan.atr))
                outcome = follow(plan, on_sessions(bars, sessions[k + 1 : k + 1 + hold + 5]))
                if len(sessions) - 1 - k < hold:
                    self.assertEqual(row[5][h], -2)
                elif outcome.status == 'not_filled':
                    self.assertEqual(row[5][h], -1)
                else:
                    self.assertEqual(outcome.status, 'closed')
                    self.assertEqual((row[5][h], row[6][h], row[7][h]),
                                     (LABELS.index(outcome.reason), outcome.r, outcome.fill))


class BuildTest(unittest.TestCase):
    def test_two_builds_give_the_same_bytes(self):
        stocks = {name: invented(260, symbol_seed=seed)[0] for seed, name in enumerate(('GAMA', 'ALFA', 'BETA'), start=1)}
        _, index, sessions = invented(260)
        with tempfile.TemporaryDirectory() as folder, \
                mock.patch.object(dataset, 'load', return_value=(stocks, index, sessions)):
            first, second = build(Path(folder)), build(Path(folder))
        self.assertEqual(list(first.symbol[:3]), ['ALFA', 'BETA', 'GAMA'])
        self.assertEqual(list(first.day), sorted(first.day))
        self.assertEqual(len(first.symbol), 3 * 60)
        self.assertEqual(first.x.dtype, np.float64)
        self.assertEqual(first.label.shape, (180, len(HOLDS)))
        for a, b in zip(first, second):
            self.assertEqual(a.tobytes(), b.tobytes())


if __name__ == '__main__':
    unittest.main()
