import math
import random
import unittest
from collections import Counter

from swing.setups import INPUTS, SETUPS, inputs, new_setups
from swing.types import Bar

base = [100.0, 101.0] * 40
CASES = [
    ([103.0], ['breakout_20d']),
    ([103.0, 104.0], []),
    ([98.0, 96.0, 94.0, 92.0], ['oversold']),
    ([100.0 - 2 * i for i in range(1, 13)] + [80.0], ['oversold_bounce']),
    ([100 + 1.5 * i for i in range(1, 11)] + [115.0, 115.5], ['breakout_20d', 'bull_flag']),
    ([99.0, 98.0, 97.0, 97.0, 98.0, 99.0, 102.0], ['breakout_20d', 'reclaim_ma20']),
]


def random_bars(seed=42, count=260):
    r, p, bars = random.Random(seed), 500.0, []
    for _ in range(count):
        o = round(p * (1 + (r.random() - 0.5) * 0.01), 2)
        c = round(o * (1 + (r.random() - 0.48) * 0.03), 2)
        h = round(max(o, c) * (1 + r.random() * 0.01), 2)
        l = round(min(o, c) * (1 - r.random() * 0.01), 2)
        bars.append(Bar('d', o, h, l, c, int(100000 * (1 + r.random()))))
        p = c
    return bars


INDEX = [round(20000 + 10 * i + 300 * math.sin(i / 15), 2) for i in range(260)]


class SetupsTest(unittest.TestCase):
    def test_each_setup(self):
        for tail, expected in CASES:
            with self.subTest(expected=expected):
                self.assertEqual(new_setups(base + tail), expected)
        self.assertEqual(new_setups(base[:64]), [])

    def test_same_as_the_skill(self):  # counted with the skill's own scan.py
        found = Counter()
        for seed in range(10):
            r, c = random.Random(seed), [100.0]
            for _ in range(299):
                c.append(round(c[-1] * (1 + (r.random() - 0.5) * 0.08), 2))
            for i in range(64, 300):
                found.update(new_setups(c[: i + 1]))
        self.assertEqual(
            found, {'breakout_20d': 146, 'bull_flag': 71, 'oversold': 36, 'oversold_bounce': 46, 'reclaim_ma20': 153}
        )


class InputsTest(unittest.TestCase):
    def test_inputs(self):
        expected = {
            **dict.fromkeys(SETUPS, 0.0),
            'rsi14': 49.036965,
            'ret20': -0.008601,
            'ret120': 0.085451,
            'dist50_atr': -0.0686,
            'dist200_atr': 1.35261,
            'atr_pct': 0.018129,
            'vol_ratio20': 1.195595,
            'nifty_above200': 1.0,
            'nifty_ret20': -0.001476,
        }
        got = inputs(random_bars(), INDEX)
        self.assertEqual(tuple(got), INPUTS)
        for name, value in expected.items():
            self.assertAlmostEqual(got[name], value, 6, name)

    def test_too_little_history_raises(self):
        with self.assertRaises(ValueError):
            inputs(random_bars()[-199:], INDEX)
        with self.assertRaises(ValueError):
            inputs(random_bars(), INDEX[-199:])
        flat = [Bar('d', 100, 100, 100, 100, 1000)] * 200
        with self.assertRaises(ValueError):
            inputs(flat, INDEX)  # an ATR of 0

    def test_volume_ratio_is_capped(self):
        bars = random_bars()
        bars[-1] = bars[-1]._replace(volume=bars[-2].volume * 1000)
        self.assertEqual(inputs(bars, INDEX)['vol_ratio20'], 10.0)
