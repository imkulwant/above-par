import json
import unittest
from pathlib import Path

import numpy as np

from research.dataset import HOLDS, Data
from research.exits import _follow, follow_variant, gap_share
from swing.setups import INPUTS
from swing.trade import follow
from swing.types import Bar, Plan

CASES = json.loads((Path(__file__).parents[3] / 'fixtures' / 'rule' / 'cases.json').read_text())
PLAN = Plan(1012.5, 950.0, 1075.0, 25, 20)
Q = [1000, 1010, 990, 1005]


def bars(*sessions):
    return [None if s is None else Bar(f'2026-01-{i + 5:02d}', *s, 1000) for i, s in enumerate(sessions)]


def outcome(o):
    return None if o.status != 'closed' else (o.exit, round(o.r, 10), o.session)


class VariantTest(unittest.TestCase):
    def check(self, sessions, v1, entry_stop, trail):
        self.assertEqual(outcome(follow(PLAN, sessions)), v1)
        self.assertEqual(outcome(follow_variant(PLAN, sessions, 'entry_stop')), entry_stop)
        self.assertEqual(outcome(follow_variant(PLAN, sessions, 'trail')), trail)

    def test_the_stop_moves_to_the_fill(self):
        self.check(bars(Q, [1000, 1055, 995, 1050], [1040, 1045, 999, 1002]), None, (1000, 0.0, 3), (1000, 0.0, 3))

    def test_the_trailing_stop_follows_the_highest_close(self):
        self.check(bars(Q, [1010, 1065, 1005, 1060], [1040, 1045, 1005, 1030]), None, None, (1010, 0.2, 3))

    def test_the_trailing_stop_is_above_the_planned_stop(self):
        self.check(bars(Q, Q, [1000, 1005, 949, 960]), (950, -1.0, 3), (950, -1.0, 3), (955, -0.9, 3))

    def test_a_gap_below_both(self):
        self.check(bars(Q, Q, [930, 960, 925, 955]), (930, -1.4, 3), (930, -1.4, 3), (930, -1.4, 3))

    def test_without_a_variant_it_is_the_rule(self):
        for case in CASES:
            plan = Plan(**case['plan'])
            sessions = [None if s is None else Bar(**s) for s in case['sessions']]
            self.assertEqual(_follow(plan, sessions, None), follow(plan, sessions), case['name'])

    def test_entry_stop_is_the_rule_while_the_high_stays_below_plus_1r(self):
        checked = 0
        for case in CASES:
            plan = Plan(**case['plan'])
            sessions = [None if s is None else Bar(**s) for s in case['sessions']]
            expected = follow(plan, sessions)
            if expected.fill is None:
                continue
            before = sessions[: expected.session - 1] if expected.status == 'closed' else sessions
            if all(s is None or s.high < expected.fill + 2 * plan.atr for s in before):
                self.assertEqual(follow_variant(plan, sessions, 'entry_stop'), expected, case['name'])
                checked += 1
        self.assertGreater(checked, 15)

    def test_an_unknown_variant(self):
        with self.assertRaises(ValueError):
            follow_variant(PLAN, bars(Q), 'later')


class GapShareTest(unittest.TestCase):
    def test_stop_exits_far_below_the_stop(self):
        # The planned stop is limit - 2.5 ATR = 87.5 with limit 100 and ATR 5; fill 100.
        # r -1.25 exits at 87.5, at the stop. r -1.6 exits at 84, 3.5 below: more than half an ATR.
        n = 4
        h = HOLDS.index(20)
        label = np.full((n, len(HOLDS)), -2, dtype=np.int8)
        label[:, h] = [1, 1, 1, 0]
        r = np.full((n, len(HOLDS)), np.nan)
        r[:, h] = [-1.25, -1.6, -1.3, 0.75]
        data = Data(np.array(['ALFA'] * n), np.array(['2024-01-02'] * n), np.zeros((n, len(INPUTS))),
                    np.full(n, 100.0), np.full(n, 5.0), label, r, np.full((n, len(HOLDS)), 100.0))
        self.assertAlmostEqual(gap_share(data), 1 / 3)


if __name__ == '__main__':
    unittest.main()
