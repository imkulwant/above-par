import copy
import json
import re
import tempfile
import unittest
from pathlib import Path

import numpy as np

from research import report
from research.choose import write_json
from research.dataset import save
from research.report import COSTS, backtest, render
from research.tests.test_choose import SESSIONS, invented
from research.walkforward import HoldoutError

STOCK_LIST = ('ALFA', 'BETA', 'GAMA', 'DELTA', 'TCS', 'TRENT', 'VEDL')


def facts(beats_par: bool = False) -> dict:
    """Invented results in the shape report.compute returns."""
    holds = [5, 10, 20, 40, 60]
    methods = ('A', 'B', 'C')
    return {
        'method': 'C' if beats_par else 'B',
        'beatsPar': beats_par,
        'trainedTo': '2026-11-26',
        'costPerSide': 0.15,
        'years': [2020, 2025],
        'answer': {'gain': 0.031, 'range': [0.004, 0.058]},
        'par': {'holds': [{'hold': h, 'target': 0.3, 'stop': 0.42, 'time': 0.28, 'profit': 0.47, 'averageR': 0.02}
                          for h in holds],
                'years': [{'year': y, 'profit': 0.46 + 0.01 * (y - 2020), 'averageR': 0.01} for y in range(2020, 2026)]},
        'methods': {
            'logLoss': {m: {str(h): 1.09 - 0.001 * i for h in holds} for i, m in enumerate(methods)},
            'passes': {m: {'lossLower': m != 'A', 'topTen': beats_par and m == 'C', 'calibrated': m != 'A'} for m in methods},
            'holdout': {'date': '2026-12-27', 'candidates': ['C'] if beats_par else [],
                        'logLoss': {'A': 1.0603, 'B': 1.0607, **({'C': 1.0590} if beats_par else {})}},
        },
        'setups': [{'name': n, 'n': 1000 * (i + 1), 'own': 0.48, 'pulled': 0.471, 'low': 0.45, 'high': 0.51}
                   for i, n in enumerate(('breakout_20d', 'bull_flag', 'oversold', 'oversold_bounce', 'reclaim_ma20'))],
        'calibration': [[1000, 0.1 * i + 0.05, 0.1 * i + 0.06] for i in range(10)],
        'costs': [{'cost': c, 'parProfit': 0.5 - c / 2, 'parR': 0.05 - c / 5, 'topProfit': 0.52 - c / 2,
                   'topR': 0.08 - c / 5, 'topLow': 0.03 - c / 5, 'topHigh': 0.13 - c / 5} for c in COSTS],
        'breakEven': {'par': 0.21, 'top': 0.33},
        'backtest': [{'hold': h, 'trades': 14000, 'predicted': 0.49, 'actual': 0.5, 'par': 0.47, 'averageR': 0.04}
                     for h in holds],
        'exits': {'holds': {str(h): {'trades': 500000, 'gapShare': 0.044, 'swing-v1': {'profit': 0.486, 'averageR': 0.083},
                                     'entry_stop': {'profit': 0.433, 'averageR': 0.073, 'difference': -0.011,
                                                    'range': [-0.018, -0.004, 0.003]},
                                     'trail': {'profit': 0.426, 'averageR': 0.06, 'difference': -0.023,
                                               'range': [-0.038, -0.008, 0.007]}} for h in (20, 40)},
                  'entry_stop': False, 'trail': False},
        'replay': {'checks': 17376, 'runs': 500, 'from': 2020, 'to': 2025, 'withinFivePoints': False,
                   'tenths': [[1738, 0.1 * i, 0.1 * i + 0.04] for i in range(10)]},
        'repeat': {'asOf': '2026-12-24', 'fingerprint': 'f' * 64, 'key': 'k' * 64,
                   'packages': {'python': '3.13.16', 'numpy': '2.5.5', 'scikit-learn': '1.10.0', 'scipy': '1.18.1'},
                   'nextTraining': '2027-03-24'},
    }


class RenderTest(unittest.TestCase):
    def test_the_answer_when_nothing_beats_par(self):
        text = render(facts(False))
        first = text.split('## 2.')[0]
        self.assertIn('Nothing beat par. The app will show chances close to par.', first)
        self.assertIn('0.33%', first)
        self.assertIn("the top 10 of method B made 0.031R more per trade than that day's average stock, "
                      'but the 95% range was 0.004R to 0.058R, and its chances were up to 1 point off', first)
        unclear = facts(False)
        unclear['answer']['range'] = [-0.003, 0.049]
        self.assertIn('the 95% range, -0.003R to 0.049R, includes 0', render(unclear))
        self.assertIn('From 0.15% per side, the 95% range of the top 10 includes a loss', first)

    def test_the_answer_when_a_method_beats_par(self):
        text = render(facts(True))
        self.assertIn("Method C beat par: its top 10 made 0.031R more per trade than that day's average stock "
                      '(95% range 0.004R to 0.058R).', text)

    def test_sixteen_rows_at_every_cost(self):
        text = render(facts())
        section = text.split('## 6.')[1].split('## 7.')[0]
        rows = [line for line in section.splitlines() if re.match(r'\| \d\.\d\d% \|', line)]
        self.assertEqual(len(rows), 16)
        self.assertEqual(len(COSTS), 16)

    def test_no_symbol_and_no_promise(self):
        for beats in (False, True):
            text = render(facts(beats))
            for symbol in STOCK_LIST:
                self.assertIsNone(re.search(rf'\b{symbol}\b', text), symbol)
            for word in ('safe', 'sure', 'guaranteed', 'winner'):
                self.assertIsNone(re.search(rf'\b{word}', text, re.IGNORECASE), word)

    def test_the_same_input_gives_the_same_bytes(self):
        self.assertEqual(render(facts()), render(copy.deepcopy(facts())))
        self.assertNotRegex(render(facts()), r'\d\d:\d\d')

    def test_backtest_has_five_rows_and_no_model_names(self):
        result = backtest(facts())
        self.assertEqual(list(result), ['from', 'to', 'costPerSide', 'rows'])
        self.assertEqual(len(result['rows']), 5)
        self.assertEqual(list(result['rows'][0]), ['hold', 'trades', 'predicted', 'actual', 'par', 'averageR'])
        text = json.dumps(result)
        self.assertNotIn('avgR', text)
        self.assertNotIn('timeQ', text)


class RunTest(unittest.TestCase):
    """A normal run never opens 2026 for a new download. --retrain does not open it at all."""

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.folder, self.model_dir = root / 'research', root / 'model'
        self.cases = root / 'score_cases.json'
        self.folder.mkdir()
        data = invented(stocks=100, step=10)
        manifest = {'asOf': SESSIONS[-1], 'firstSession': SESSIONS[0], 'lastSession': SESSIONS[-1],
                    'fingerprint': 'new' + '0' * 61}
        (self.folder / 'manifest.json').write_text(json.dumps(manifest))
        save(data, self.folder / 'dataset.npz', manifest['fingerprint'])
        write_json(self.model_dir / 'holdout-2026.json',
                   {'date': '2026-12-27', 'key': 'old', 'candidates': [], 'logLoss': {'A': {'20': 1.06}, 'B': {'20': 1.07}}})
        write_json(self.model_dir / 'model.json', {'method': 'B', 'beatsPar': False})
        self.holdout = (self.model_dir / 'holdout-2026.json').read_bytes()
        self.extra = {'exits_result': facts()['exits'], 'replay_result': facts()['replay']}

    def run_report(self, retrain: bool):
        return report.run(self.folder, self.model_dir, self.cases, retrain=retrain, **self.extra)

    def test_a_new_download_cannot_open_2026_again(self):
        with self.assertRaisesRegex(HoldoutError, '2026 was already used on 2026-12-27'):
            self.run_report(False)

    def test_retrain_keeps_the_choice(self):
        self.assertEqual(self.run_report(True), 0)
        model = json.loads((self.model_dir / 'model.json').read_text())
        self.assertEqual((model['method'], model['beatsPar']), ('B', False))
        self.assertEqual((self.model_dir / 'holdout-2026.json').read_bytes(), self.holdout)
        self.assertTrue((self.model_dir / 'REPORT.md').read_text().startswith('# '))
        self.assertEqual(len(json.loads((self.model_dir / 'backtest.json').read_text())['rows']), 5)
        self.assertEqual(json.loads(self.cases.read_text())['model']['method'], 'C')
        self.assertTrue(np.isfinite(model['par']['20']['se']))


if __name__ == '__main__':
    unittest.main()
