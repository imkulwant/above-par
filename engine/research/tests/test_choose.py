import json
import tempfile
import unittest
from pathlib import Path

import numpy as np

from research.choose import config_key, choose, model_json, open_holdout, score_cases, write_json
from research.dataset import HOLDS, Data
from research.walkforward import HoldoutError, split
from swing.calendar import Calendar
from swing.setups import INPUTS, SETUPS

SESSIONS = Calendar.load().between('2019-01-01', '2026-12-24')
MANIFEST = {'fingerprint': 'f' * 64}


def result(loss: float, passing: bool) -> dict:
    return {20: {'logLoss': loss, 'topTenRange': [0.01 if passing else -0.01, 0.05, 0.01],
                 'tenths': [(10, 0.4, 0.41 if passing else 0.5)] * 10}}


def holdout(a: float, b: float, c: float) -> dict:
    return {'date': '2026-12-28', 'logLoss': {m: {'20': v} for m, v in (('A', a), ('B', b), ('C', c))}}


def invented(stocks: int = 12, step: int = 3, seed: int = 4) -> Data:
    rng = np.random.default_rng(seed)
    days = SESSIONS[:-70:step]
    n = len(days) * stocks
    x = rng.normal(size=(n, len(INPUTS)))
    for name in SETUPS:
        x[:, INPUTS.index(name)] = rng.random(n) < 0.1
    label = rng.choice([0, 1, 2], size=(n, len(HOLDS)), p=[0.3, 0.4, 0.3]).astype(np.int8)
    r = np.where(label == 0, 1.5, np.where(label == 1, -1.0, rng.uniform(-0.6, 0.6, (n, len(HOLDS)))))
    return Data(np.array([f'S{i:02d}' for _ in days for i in range(stocks)]), np.array([d for d in days for _ in range(stocks)]),
                x, np.full(n, 100.0), np.full(n, 2.0), label, r, np.full((n, len(HOLDS)), 100.0))


class HoldoutTest(unittest.TestCase):
    def test_2026_is_opened_once_per_key(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'holdout-2026.json'
            data = invented(stocks=2, step=20)
            token = open_holdout(path, 'k1', ['C'], today='2026-12-28')
            stored = json.loads(path.read_text())
            self.assertEqual((stored['date'], stored['key'], stored['candidates']), ('2026-12-28', 'k1', ['C']))
            train, test = split(data, SESSIONS, 2026, 20, token=token)
            self.assertTrue(len(test) > 0 and all(d.startswith('2026') for d in data.day[test]))
            self.assertTrue(open_holdout(path, 'k1', ['C'], today='2027-01-04'))
            self.assertEqual(json.loads(path.read_text())['date'], '2026-12-28')
            with self.assertRaisesRegex(HoldoutError, '2026 was already used on 2026-12-28. New ideas can only be '
                                                      'judged on sessions after that report.'):
                open_holdout(path, 'k2', ['C'], today='2027-01-04')

    def test_the_key_changes_with_the_data(self):
        self.assertEqual(config_key(MANIFEST), config_key(dict(MANIFEST)))
        self.assertNotEqual(config_key(MANIFEST), config_key({'fingerprint': 'e' * 64}))
        self.assertEqual(len(config_key(MANIFEST)), 64)


class ChooseTest(unittest.TestCase):
    def test_c_passes_and_wins(self):
        results = {'A': result(1.09, False), 'B': result(1.08, True), 'C': result(1.07, True)}
        self.assertEqual(choose(results, holdout(1.10, 1.09, 1.08)), ('C', True))

    def test_c_loses_and_b_wins(self):
        results = {'A': result(1.09, False), 'B': result(1.08, True), 'C': result(1.07, True)}
        self.assertEqual(choose(results, holdout(1.10, 1.09, 1.095)), ('B', True))

    def test_nothing_passes(self):
        results = {'A': result(1.09, False), 'B': result(1.08, False), 'C': result(1.07, False)}
        self.assertEqual(choose(results, holdout(1.10, 1.00, 0.90)), ('B', False))

    def test_c_passes_and_loses_while_b_does_not_pass(self):
        results = {'A': result(1.09, False), 'B': result(1.10, False), 'C': result(1.07, True)}
        self.assertEqual(choose(results, holdout(1.10, 1.09, 1.20)), ('B', False))


class ModelTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = invented()
        cls.model = model_json(cls.data, 'C', True, sessions=SESSIONS)

    def test_shape_and_order(self):
        model = self.model
        self.assertEqual(list(model), ['schemaVersion', 'method', 'beatsPar', 'trainedTo', 'par', 'setups', 'regression'])
        self.assertEqual(list(model['par']), [str(h) for h in HOLDS])
        self.assertEqual(list(model['par']['20']), ['target', 'stop', 'time', 'timeQ', 'avgR', 'se'])
        self.assertEqual(list(model['setups']), list(SETUPS))
        self.assertEqual(list(model['setups']['oversold']['20']), ['target', 'stop', 'time', 'timeQ', 'avgR', 'se', 'n'])
        self.assertEqual(list(model['regression']['20']),
                         ['inputs', 'mean', 'scale', 'classes', 'coef', 'intercept', 'avgRByClass', 'timeQ', 'se'])
        self.assertEqual(model['trainedTo'], max(d for d in self.data.day))

    def test_a_setup_is_never_surer_than_par(self):
        for name in SETUPS:
            for hold in model_hold_keys():
                self.assertGreaterEqual(self.model['setups'][name][hold]['se'], self.model['par'][hold]['se'])
        self.assertGreater(self.model['par']['20']['se'], 0)
        self.assertGreater(self.model['regression']['20']['se'], 0)

    def test_regression_is_null_unless_c(self):
        self.assertIsNone(model_json(self.data, 'B', False, sessions=SESSIONS)['regression'])
        with self.assertRaises(ValueError):
            model_json(self.data, 'A', True, sessions=SESSIONS)

    def test_written_with_ten_digits_and_a_line_break(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'model.json'
            write_json(path, {'a': 1 / 3, 'b': [2 / 3, 10.0], 'c': None})
            text = path.read_text()
        self.assertTrue(text.endswith('}\n'))
        self.assertEqual(json.loads(text), {'a': 0.3333333333, 'b': [0.6666666667, 10.0], 'c': None})

    def test_score_cases_hold_scikit_learns_chances(self):
        cases = score_cases(self.data, self.model)
        self.assertEqual(cases['model']['method'], 'C')
        self.assertEqual(len(cases['cases']), 20)
        case = cases['cases'][0]
        self.assertEqual(list(case), ['setups', 'values', 'expected'])
        self.assertEqual(list(case['values']), list(INPUTS))
        self.assertEqual(list(case['expected']), [str(h) for h in HOLDS])
        for case in cases['cases']:
            self.assertEqual(sorted(case['setups']), sorted(s for s in SETUPS if case['values'][s] == 1.0))
            for chances in case['expected'].values():
                self.assertAlmostEqual(sum(chances), 1.0, 9)
        self.assertEqual(score_cases(self.data, self.model), cases)


def model_hold_keys():
    return [str(h) for h in HOLDS]


if __name__ == '__main__':
    unittest.main()
