import json
import unittest
from pathlib import Path

from swing.replay import EXTRA, HISTORY, RUNS, random_from, replay, seed_of
from swing.types import Bar, Plan

CASES_FILE = Path(__file__).resolve().parents[2] / 'fixtures' / 'replay' / 'cases.json'
PLAN = Plan(1012.5, 950, 1075, 25, 20)
QUIET = (1000, 1005, 995, 1000)
FIELDS = ('target', 'stop', 'time', 'avgR', 'se')


def history():
    draw, bars = random_from(7), [(1000.0,) * 4]
    for _ in range(250):
        p = bars[-1][3]
        o = round(p * (1 + (draw() - .5) * .01), 2); c = round(o * (1 + (draw() - .5) * .04), 2)
        h = round(max(o, c) * (1 + draw() * .01), 2); l = round(min(o, c) * (1 - draw() * .01), 2)
        bars.append((o, h, l, c))
    scale = 1000 / bars[-1][3]                     # the last close becomes exactly 1000
    return [Bar(f'h{i}', *(round(x * scale, 2) for x in b), 1000) for i, b in enumerate(bars)]


def quiet(count):
    return [Bar(f's{i}', *QUIET, 1000) for i in range(count)]


TABLE = [
    ('2 quiet', quiet(2), '2026-12-28-ALFA-20|2026-12-29',
     (0.1455, 0.3035, 0.551, -0.065462, 0.011147), (-1.032451, 0.113201, 1.250599)),
    ('15 quiet', quiet(15), '2026-12-28-ALFA-20|2027-01-15',
     (0.0035, 0.0605, 0.936, -0.098589, 0.011087), (-1.080891, -0.052878, 1.199628)),
    ('18 quiet, then None', quiet(18) + [None], '2026-12-28-ALFA-20|2027-01-21',
     (0, 0, 1, -0.101374, 0.010828), (-0.602902, -0.098141, 0.362209)),
]


class ReplayTest(unittest.TestCase):
    def test_constants(self):
        self.assertEqual((RUNS, HISTORY, EXTRA), (2000, 250, 5))

    def test_the_generator(self):
        self.assertEqual([seed_of(s) for s in ('', 'a', 'foobar', '2026-12-28-ALFA-20|2026-12-29')],
                         [2166136261, 3826002220, 3214735720, 944754418])
        draw = random_from(0)
        self.assertEqual([draw() for _ in range(3)], [0.26642920868471265, 0.0003297457005828619, 0.2232720274478197])

    def test_history(self):
        self.assertEqual(history()[-1][1:5], (1002.61, 1010.14, 994.77, 1000.0))

    def test_the_table(self):
        hist = history()
        for name, sessions, key, expected, quantiles in TABLE:
            odds = replay(PLAN, 1005, sessions, hist, key)
            self.assertEqual(list(odds), ['target', 'stop', 'time', 'timeQ', 'avgR', 'se'], name)
            self.assertEqual([round(odds[f], 6) for f in FIELDS], list(expected), name)
            self.assertEqual(len(odds['timeQ']), 11)
            self.assertEqual([round(odds['timeQ'][i], 6) for i in (0, 5, 10)], list(quantiles), name)

    def test_the_same_key_gives_the_same_odds(self):
        hist = history()
        self.assertEqual(replay(PLAN, 1005, quiet(2), hist, 'k', runs=50), replay(PLAN, 1005, quiet(2), hist, 'k', runs=50))
        self.assertNotEqual(replay(PLAN, 1005, quiet(2), hist, 'k', runs=50), replay(PLAN, 1005, quiet(2), hist, 'j', runs=50))

    def test_the_cases_file(self):
        """Both languages are held to the same numbers."""
        cases = json.loads(CASES_FILE.read_text())
        self.assertEqual([c['name'] for c in cases], [t[0] for t in TABLE])
        hist = history()
        for case, (name, sessions, key, _, _) in zip(cases, TABLE):
            self.assertEqual(case['history'], [b._asdict() for b in hist])
            self.assertEqual(case['sessions'], [None if b is None else b._asdict() for b in sessions])
            self.assertEqual((case['key'], case['runs'], case['fill']), (key, RUNS, 1005))
            plan = Plan(**case['plan'])
            got = replay(plan, case['fill'], [None if b is None else Bar(**b) for b in case['sessions']],
                         [Bar(**b) for b in case['history']], case['key'], runs=case['runs'])
            self.assertEqual(got, case['expected'], name)


if __name__ == '__main__':
    unittest.main()
