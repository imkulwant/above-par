import unittest

from swing.ticks import entry_tick, round_to, tick_for
from swing.types import Bar


class TicksTest(unittest.TestCase):
    def test_boundaries(self):
        prices = (249.99, 250, 1000, 1000.05, 5000, 5000.1, 10000, 20000, 20001)
        self.assertEqual([tick_for(p) for p in prices], [0.01, 0.05, 0.05, 0.1, 0.1, 0.5, 0.5, 1.0, 5.0])

    def test_rounding(self):
        self.assertEqual(round_to(1250.185, 0.1, 'down'), 1250.1)
        self.assertEqual(round_to(1015.06, 0.1, 'up'), 1015.1)
        self.assertEqual(round_to(612.375, 0.05, 'nearest'), 612.4)
        for mode in ('nearest', 'down', 'up'):
            self.assertEqual(round_to(1012.5, 0.1, mode), 1012.5)  # already on a step
        with self.assertRaises(ValueError):
            round_to(1, 0.1, 'other')

    def test_the_tick_comes_from_the_month_before_the_entry(self):
        bars = [
            Bar(d, c, c, c, c, 1)
            for d, c in (('2026-12-30', 990), ('2026-12-31', 1010), ('2027-01-28', 1020), ('2027-01-29', 995))
        ]
        self.assertEqual(entry_tick(bars[:2], '2027-01-04'), 0.1)  # signal on the last session of December
        self.assertEqual(entry_tick(bars, '2027-01-29'), 0.1)  # still the close of December
        self.assertEqual(entry_tick(bars, '2027-02-01'), 0.05)
        with self.assertRaises(ValueError):
            entry_tick(bars, '2026-12-31')  # no close before December
