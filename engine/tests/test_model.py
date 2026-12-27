"""Checks the published model with the standard library only. Skips until
Task 3.6 has written engine/model/model.json."""

import json
import unittest
from pathlib import Path

from swing.setups import INPUTS, SETUPS

ROOT = Path(__file__).resolve().parents[2]
MODEL = ROOT / 'engine' / 'model' / 'model.json'
CASES = ROOT / 'engine' / 'tests' / 'fixtures' / 'score_cases.json'
HOLDS = ['5', '10', '20', '40', '60']
ODDS = ['target', 'stop', 'time', 'timeQ', 'avgR', 'se']


@unittest.skipUnless(MODEL.exists() and CASES.exists(), 'engine/model/model.json is written in Task 3.6')
class ModelFileTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.model = json.loads(MODEL.read_text())
        cls.cases = json.loads(CASES.read_text())

    def check_odds(self, odds, extra=()):
        self.assertEqual(list(odds), ODDS + list(extra))
        self.assertAlmostEqual(odds['target'] + odds['stop'] + odds['time'], 1.0, delta=1e-9)
        self.assertEqual(len(odds['timeQ']), 11)
        self.assertEqual(odds['timeQ'], sorted(odds['timeQ']))
        self.assertGreaterEqual(odds['se'], 0)

    def test_top_level(self):
        m = self.model
        self.assertEqual(list(m), ['schemaVersion', 'method', 'beatsPar', 'trainedTo', 'par', 'setups', 'regression'])
        self.assertEqual(m['schemaVersion'], 1)
        self.assertIn(m['method'], ('A', 'B', 'C'))
        self.assertFalse(m['beatsPar'] and m['method'] == 'A')
        self.assertTrue(MODEL.read_text().endswith('\n'))

    def test_par_and_setups(self):
        self.assertEqual(list(self.model['par']), HOLDS)
        for odds in self.model['par'].values():
            self.check_odds(odds)
        self.assertEqual(list(self.model['setups']), list(SETUPS))
        for by_hold in self.model['setups'].values():
            self.assertEqual(list(by_hold), HOLDS)
            for odds in by_hold.values():
                self.check_odds(odds, ['n'])

    def test_regression(self):
        if self.model['method'] != 'C':
            self.assertIsNone(self.model['regression'])
        self.check_regression(self.cases['model']['regression'])
        if self.model['regression'] is not None:
            self.check_regression(self.model['regression'])

    def check_regression(self, regression):
        self.assertEqual(list(regression), HOLDS)
        for entry in regression.values():
            self.assertEqual(entry['inputs'], list(INPUTS))
            self.assertEqual(entry['classes'], ['target', 'stop', 'time'])
            self.assertEqual([len(row) for row in entry['coef']], [len(INPUTS)] * 3)
            self.assertEqual(len(entry['intercept']), 3)
            self.assertEqual((len(entry['mean']), len(entry['scale'])), (len(INPUTS), len(INPUTS)))
            self.assertEqual(entry['timeQ'], sorted(entry['timeQ']))

    def test_score_cases(self):
        self.assertEqual(len(self.cases['cases']), 20)
        for case in self.cases['cases']:
            self.assertEqual(list(case['expected']), HOLDS)
            for chances in case['expected'].values():
                self.assertAlmostEqual(sum(chances), 1.0, delta=1e-9)


if __name__ == '__main__':
    unittest.main()
