import unittest

import numpy as np

from research.dataset import HOLDS, Data
from research.methods import Rates
from research.walkforward import (
    HoldoutError,
    evaluate,
    log_loss,
    month_range,
    passes,
    split,
    tenths,
    top_ten,
)
from swing.calendar import Calendar
from swing.setups import INPUTS

TWENTY = HOLDS.index(20)
SESSIONS = Calendar.load().between('2019-01-01', '2026-12-24')


def invented(days, per_day: int, seed: int = 2) -> Data:
    """per_day invented stocks on each day. Label 0 makes 1.5R, 1 loses 1R, 2 loses 0.1R to 0.5R."""
    rng = np.random.default_rng(seed)
    n = len(days) * per_day
    labels = rng.choice([0, 1, 2], size=n, p=[0.3, 0.4, 0.3])
    r = np.where(labels == 0, 1.5, np.where(labels == 1, -1.0, -rng.uniform(0.1, 0.5, n)))
    label = np.full((n, len(HOLDS)), -2, dtype=np.int8)
    label[:, TWENTY] = labels
    rs = np.full((n, len(HOLDS)), np.nan)
    rs[:, TWENTY] = r
    return Data(
        symbol=np.array([f'S{i:03d}' for _ in days for i in range(per_day)]),
        day=np.array([d for d in days for _ in range(per_day)]),
        x=np.zeros((n, len(INPUTS))), limit=np.full(n, 100.0), atr=np.full(n, 2.0),
        label=label, r=rs, fill=np.full((n, len(HOLDS)), 100.0),
    )


def rates_from(target, stop, time, q=None) -> Rates:
    n = len(target)
    q = np.tile(np.linspace(-0.5, -0.1, 11), (n, 1)) if q is None else q
    return Rates(np.asarray(target, float), np.asarray(stop, float), np.asarray(time, float), q, np.zeros(n))


class SplitTest(unittest.TestCase):
    def setUp(self):
        self.data = invented([d for d in SESSIONS if d < '2021-01-01'][::5], 2)

    def test_months_are_drawn_as_a_whole(self):
        low, high, se = month_range(['2020-01', '2020-02', '2020-03'], [3.0, -1.0, 4.0], [10, 10, 20])
        self.assertAlmostEqual(low, -0.1)
        self.assertAlmostEqual(high, 0.3)
        self.assertAlmostEqual(se, 0.0887395, 6)

    def test_the_gap(self):
        train, test = split(self.data, SESSIONS, 2020, 20)
        self.assertLess(max(SESSIONS.index(d) + 20 for d in self.data.day[train]), SESSIONS.index('2020-01-01'))
        self.assertEqual({d[:4] for d in self.data.day[test]}, {'2020'})
        last_kept = SESSIONS[max(SESSIONS.index(d) for d in self.data.day[train])]
        first_left = min(d for d in self.data.day if last_kept < d < '2020-01-01')
        self.assertGreaterEqual(SESSIONS.index(first_left) + 20, SESSIONS.index('2020-01-01'))

    def test_only_known_rows_are_used(self):
        data = self.data._replace(label=self.data.label.copy())
        data.label[-1, TWENTY] = -1
        _, test = split(data, SESSIONS, 2020, 20)
        self.assertNotIn(len(data.day) - 1, test)

    def test_2026_is_closed(self):
        with self.assertRaisesRegex(HoldoutError, 'Task 3.6'):
            split(self.data, SESSIONS, 2026, 20)
        with self.assertRaisesRegex(HoldoutError, 'Task 3.6'):
            split(self.data, SESSIONS, 2026, 20, token=object())


class MeasuresTest(unittest.TestCase):
    def test_log_loss(self):
        rates = rates_from([1 / 3] * 3, [1 / 3] * 3, [1 / 3] * 3)
        self.assertAlmostEqual(log_loss(rates, np.array([0, 1, 2])), 1.098612, 6)

    def test_top_ten_breaks_ties_by_average_then_symbol(self):
        day = np.array(['2024-01-02'] * 12)
        symbol = np.array([f'S{i:02d}' for i in range(12)][::-1])
        chance = np.array([0.5] * 12)
        average = np.array([0.1] * 10 + [0.2, 0.2])
        self.assertEqual(len(top_ten(day, symbol, chance, average)), 0)   # fewer than 100 stocks: the day does not count
        picked = top_ten(day, symbol, chance, average, min_stocks=12)
        self.assertEqual(list(picked[:2]), [11, 10])        # the higher average first, S00 before S01
        self.assertEqual(len(picked), 10)
        self.assertEqual(list(symbol[picked[2:]]), [f'S{i:02d}' for i in range(2, 10)])

    def test_tenths_have_equal_sizes(self):
        groups = tenths(np.linspace(0, 1, 25), np.ones(25, dtype=bool))
        sizes = [count for count, _, _ in groups]
        self.assertEqual((len(groups), sum(sizes)), (10, 25))
        self.assertLessEqual(max(sizes) - min(sizes), 1)


class PassesTest(unittest.TestCase):
    def test_a_method_that_knows_the_answer_passes_and_random_chances_do_not(self):
        days = [d for d in SESSIONS if d.startswith('2023')][:120]
        data = invented(days, 110)
        rows = np.arange(len(data.day))
        labels = data.label[rows, TWENTY]
        n = len(rows)
        par = rates_from(np.full(n, 0.3), np.full(n, 0.4), np.full(n, 0.3))
        sure = np.where(labels == 0, 0.98, 0.01)
        oracle = rates_from(sure, np.where(labels == 1, 0.98, 0.01), np.where(labels == 2, 0.98, 0.01))
        draw = np.random.default_rng(7).dirichlet([1, 1, 1], n)
        noise = rates_from(draw[:, 0], draw[:, 1], draw[:, 2])
        results = {name: {20: evaluate(data, rows, rates, 20)}
                   for name, rates in (('A', par), ('B', noise), ('C', oracle))}
        self.assertEqual(passes('A', results), {'lossLower': False, 'topTen': False, 'calibrated': False})
        self.assertEqual(passes('C', results), {'lossLower': True, 'topTen': True, 'calibrated': True})
        self.assertNotEqual(passes('B', results), {'lossLower': True, 'topTen': True, 'calibrated': True})
        self.assertFalse(passes('B', results)['lossLower'])


if __name__ == '__main__':
    unittest.main()
