import json
import unittest
from pathlib import Path

from swing.trade import FIRST_SALE, RULE, atr14, follow, make_plan, rescale
from swing.types import Bar, Plan

CASES = json.loads((Path(__file__).parents[2] / 'fixtures' / 'rule' / 'cases.json').read_text())
PLAN = Plan(1012.5, 950.0, 1075.0, 25, 5)


def bar(session):
    return None if session is None else Bar(**session)


class RuleCasesTest(unittest.TestCase):
    def test_no_case_is_lost(self):
        self.assertEqual(len(CASES), 29)
        self.assertEqual((RULE, FIRST_SALE), ('swing-v1', 3))

    def test_every_case(self):
        for case in CASES:
            with self.subTest(case['name']):
                outcome = follow(Plan(**case['plan']), [bar(s) for s in case['sessions']])._asdict()
                expected = case['expected']
                if expected['r'] is None:
                    self.assertIsNone(outcome['r'])
                else:
                    self.assertAlmostEqual(outcome['r'], expected['r'], 6)
                del outcome['r'], expected['r']
                self.assertEqual(outcome, expected)


class RuleTest(unittest.TestCase):
    def test_plans(self):
        self.assertEqual(make_plan(1000, 25, 0.1, 20), Plan(1012.5, 950.0, 1075.0, 25, 20))
        self.assertEqual(make_plan(1234.5, 31.37, 0.1, 20), Plan(1250.1, 1171.8, 1328.6, 31.37, 20))
        self.assertEqual(make_plan(249.9, 6.13, 0.01, 20), Plan(252.96, 237.64, 268.29, 6.13, 20))
        self.assertEqual(make_plan(612.35, 14.2, 0.05, 20), Plan(619.45, 583.95, 654.95, 14.2, 20))

    def test_atr(self):
        bars = [Bar('d', 100, 102, 99, 101, 1)] * 15
        self.assertEqual(atr14(bars), 3.0)
        self.assertAlmostEqual(atr14(bars[:-1] + [Bar('d', 110, 112, 108, 111, 1)]), 3.571429, 6)  # counts the gap
        with self.assertRaises(ValueError):
            atr14(bars[1:])  # 14 true ranges need 15 bars

    def test_a_split_rescales_the_plan(self):
        self.assertEqual(rescale(Plan(1012.5, 950, 1075, 25, 5), 5), Plan(202.5, 190, 215, 5, 5))

    def test_a_real_purchase_price_replaces_the_fill(self):
        never = Bar('2026-01-05', 1020, 1030, 1012.6, 1025, 1000)
        outcome = follow(PLAN, [never], 1012.5)
        self.assertEqual(outcome[:2] + outcome[-1:], ('open', 1012.5, 1))

    def test_the_five_holding_times_share_one_path(self):
        calm = [Bar(f'd{i}', 1000, 1010, 990, 1005, 1000) for i in range(1, 61)]
        for hold in (5, 10, 20, 40, 60):
            self.assertEqual(follow(PLAN._replace(hold=hold), calm)[3:], (f'd{hold}', 'time', 0.1, hold))
