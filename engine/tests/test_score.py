import json
import unittest
from pathlib import Path

from swing.score import score
from swing.setups import INPUTS, SETUPS

CASES = json.loads((Path(__file__).parent / 'fixtures' / 'score_cases.json').read_text())
HOLDS = ('5', '10', '20', '40', '60')


def odds(target=0.3, stop=0.4, time=0.3, avg=0.0, se=0.01, q=None):
    return {'target': target, 'stop': stop, 'time': time, 'timeQ': q or [0.1 * i - 0.5 for i in range(11)],
            'avgR': avg, 'se': se}


def model(method='B', regression=None):
    par = {h: odds() for h in HOLDS}
    setups = {name: {h: {**odds(), 'n': 0} for h in HOLDS} for name in SETUPS}
    setups['breakout_20d'] = {h: {**odds(0.36, 0.34, 0.30, 0.2, 0.02, [0.1 * i - 0.4 for i in range(11)]), 'n': 300}
                              for h in HOLDS}
    setups['reclaim_ma20'] = {h: {**odds(0.32, 0.38, 0.30, 0.0, 0.03, [0.1 * i - 0.6 for i in range(11)]), 'n': 100}
                              for h in HOLDS}
    return {'schemaVersion': 1, 'method': method, 'beatsPar': False, 'trainedTo': '2026-11-26',
            'par': par, 'setups': setups, 'regression': regression}


VALUES = {name: 0.0 for name in INPUTS}


class ScoreTest(unittest.TestCase):
    def test_par_whatever_the_setups(self):
        m = model('A')
        result = score(m, ['breakout_20d'], VALUES)
        self.assertEqual(list(result), list(HOLDS))
        for h in HOLDS:
            self.assertEqual(result[h], m['par'][h])

    def test_setups_are_weighted_by_n(self):
        result = score(model('B'), ['breakout_20d', 'reclaim_ma20'], VALUES)['20']
        self.assertAlmostEqual(result['target'], 0.35)
        self.assertAlmostEqual(result['stop'], 0.35)
        self.assertAlmostEqual(result['time'], 0.30)
        self.assertAlmostEqual(result['avgR'], 0.15)
        self.assertAlmostEqual(result['se'], 0.0225)
        self.assertAlmostEqual(result['timeQ'][0], -0.45)
        self.assertNotIn('n', result)
        self.assertEqual(list(result), ['target', 'stop', 'time', 'timeQ', 'avgR', 'se'])

    def test_no_setup_gives_par(self):
        m = model('B')
        self.assertEqual(score(m, [], VALUES)['20'], m['par']['20'])
        self.assertEqual(score(m, ['oversold'], VALUES)['20'], m['par']['20'])   # n 0

    def test_zero_coefficients_give_equal_chances(self):
        entry = {'inputs': list(INPUTS), 'mean': [0.0] * 14, 'scale': [1.0] * 14, 'classes': ['target', 'stop', 'time'],
                 'coef': [[0.0] * 14] * 3, 'intercept': [0.0] * 3, 'avgRByClass': [1.4, -1.05, 0.1],
                 'timeQ': [0.0] * 11, 'se': 0.02}
        result = score(model('C', {h: entry for h in HOLDS}), [], VALUES)['20']
        for k in ('target', 'stop', 'time'):
            self.assertAlmostEqual(result[k], 1 / 3)
        self.assertAlmostEqual(result['avgR'], 0.15)
        self.assertEqual(result['se'], 0.02)

    def test_large_inputs_do_not_overflow(self):
        entry = {'inputs': list(INPUTS), 'mean': [0.0] * 14, 'scale': [1.0] * 14, 'classes': ['target', 'stop', 'time'],
                 'coef': [[50.0] * 14, [-50.0] * 14, [0.0] * 14], 'intercept': [0.0] * 3, 'avgRByClass': [1, -1, 0],
                 'timeQ': [0.0] * 11, 'se': 0.02}
        values = {name: 1e6 for name in INPUTS}
        result = score(model('C', {h: entry for h in HOLDS}), [], values)['20']
        self.assertAlmostEqual(result['target'] + result['stop'] + result['time'], 1.0)
        self.assertAlmostEqual(result['target'], 1.0)

    def test_scikit_learns_own_chances(self):
        for case in CASES['cases']:
            result = score(CASES['model'], case['setups'], case['values'])
            for h in HOLDS:
                got = [result[h][k] for k in ('target', 'stop', 'time')]
                for a, b in zip(got, case['expected'][h]):
                    self.assertAlmostEqual(a, b, 6)


if __name__ == '__main__':
    unittest.main()
