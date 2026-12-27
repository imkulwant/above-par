import json
import unittest

import numpy as np

from research.dataset import HOLDS, Data
from research.methods import PULL, Rates, fit, predict, profit_chance
from swing.setups import INPUTS, SETUPS

TWENTY = HOLDS.index(20)


def make_data(labels, r=None, x=None) -> Data:
    """Invented rows: the labels at 20 sessions, -2 for the other holding times."""
    n = len(labels)
    label = np.full((n, len(HOLDS)), -2, dtype=np.int8)
    label[:, TWENTY] = labels
    rs = np.full((n, len(HOLDS)), np.nan)
    rs[:, TWENTY] = r if r is not None else np.where(np.array(labels) == 0, 1.5, np.where(np.array(labels) == 1, -1.0, 0.1))
    return Data(
        symbol=np.array(['ALFA'] * n), day=np.array(['2024-01-02'] * n),
        x=np.zeros((n, len(INPUTS))) if x is None else x, limit=np.full(n, 100.0), atr=np.full(n, 2.0),
        label=label, r=rs, fill=np.full((n, len(HOLDS)), 100.0),
    )


def with_setup(data: Data, rows, setup: str) -> Data:
    x = data.x.copy()
    x[rows, INPUTS.index(setup)] = 1.0
    return data._replace(x=x)


def everything(data: Data) -> np.ndarray:
    return np.arange(len(data.symbol))


class ParTest(unittest.TestCase):
    def test_par_counts_the_labels(self):
        data = make_data([0, 0, 0, 1, 1, 1, 1, 2, 2, 2], r=[1.5, 1.5, 1.5, -1, -1, -1, -1, -0.2, 0.0, 0.4])
        fitted = fit('A', data, everything(data), 20)
        self.assertEqual([round(fitted[k], 12) for k in ('target', 'stop', 'time')], [0.3, 0.4, 0.3])
        self.assertAlmostEqual(fitted['avgR'], 0.07)
        self.assertEqual(len(fitted['timeQ']), 11)
        self.assertAlmostEqual(fitted['timeQ'][0], -0.2)
        self.assertAlmostEqual(fitted['timeQ'][5], 0.0)
        self.assertAlmostEqual(fitted['timeQ'][10], 0.4)
        rates = predict('A', fitted, data, np.array([0, 4]))
        self.assertEqual(list(rates.target), [fitted['target']] * 2)
        self.assertEqual(rates.timeQ.shape, (2, 11))
        json.dumps(fitted)

    def test_rows_that_are_not_known_are_left_out(self):
        data = make_data([0, 1, 2, -1, -2, -2])
        fitted = fit('A', data, everything(data), 20)
        self.assertAlmostEqual(fitted['target'], 1 / 3)


class SetupsTest(unittest.TestCase):
    def test_a_setup_is_pulled_halfway_at_5000_rows(self):
        labels = [0] * 2000 + [1] * 3000 + [0] * 1000 + [1] * 4000   # setup rows first: target 0.40. All: 0.30
        data = with_setup(make_data(labels), slice(0, 5000), 'breakout_20d')
        fitted = fit('B', data, everything(data), 20)
        self.assertEqual(PULL, 5000)
        self.assertAlmostEqual(fitted['par']['target'], 0.30)
        self.assertEqual(fitted['setups']['breakout_20d']['n'], 5000)
        self.assertAlmostEqual(fitted['setups']['breakout_20d']['target'], 0.35)
        self.assertEqual(fitted['setups']['oversold']['n'], 0)
        self.assertAlmostEqual(fitted['setups']['oversold']['target'], 0.30)
        self.assertEqual(sorted(fitted['setups']), sorted(SETUPS))
        json.dumps(fitted)

    def test_several_setups_are_weighted_by_n(self):
        par = {'target': 0.3, 'stop': 0.4, 'time': 0.3, 'avgR': 0.0, 'timeQ': [0.0] * 11}
        fitted = {'par': par, 'setups': {name: {**par, 'n': 0} for name in SETUPS}}
        fitted['setups']['breakout_20d'] = {**par, 'target': 0.36, 'stop': 0.34, 'n': 300}
        fitted['setups']['reclaim_ma20'] = {**par, 'target': 0.32, 'stop': 0.38, 'n': 100}
        data = with_setup(with_setup(make_data([0, 0]), [0], 'breakout_20d'), [0], 'reclaim_ma20')
        rates = predict('B', fitted, data, np.array([0, 1]))
        self.assertAlmostEqual(rates.target[0], 0.35)
        self.assertAlmostEqual(rates.stop[0], 0.35)
        self.assertAlmostEqual(rates.target[1], 0.30)


class ProfitChanceTest(unittest.TestCase):
    def rates(self, n=1):
        q = [-0.95, -0.62, -0.41, -0.22, -0.05, 0.1, 0.28, 0.47, 0.7, 0.98, 1.45]
        return Rates(np.full(n, 0.33), np.full(n, 0.40), np.full(n, 0.27), np.tile(q, (n, 1)), np.zeros(n))

    def test_the_apps_own_number(self):
        self.assertAlmostEqual(profit_chance(self.rates(), np.array([0.051172]))[0], 0.473789, 6)

    def test_outside_the_points(self):
        chances = profit_chance(self.rates(3), np.array([-2.0, 1.45, 3.0]))
        self.assertAlmostEqual(chances[0], 0.33 + 0.27)
        self.assertAlmostEqual(chances[1], 0.33)
        self.assertAlmostEqual(chances[2], 0.33)


class RegressionTest(unittest.TestCase):
    def setUp(self):
        rng = np.random.default_rng(3)
        n = 20_000
        x = rng.normal(size=(n, len(INPUTS)))
        ret20 = x[:, INPUTS.index('ret20')]
        p_target = 1 / (1 + np.exp(-2 * ret20))
        draw = rng.random(n)
        labels = np.where(draw < p_target * 0.6, 0, np.where(draw < 0.6, 1, 2))
        self.data = make_data(labels, x=x)

    def test_only_ret20_matters(self):
        fitted = fit('C', self.data, everything(self.data), 20)
        self.assertEqual(fitted['inputs'], list(INPUTS))
        self.assertEqual(fitted['classes'], ['target', 'stop', 'time'])
        coef = np.array(fitted['coef'])
        self.assertEqual(coef.shape, (3, len(INPUTS)))
        self.assertEqual(int(np.argmax(coef[0])), INPUTS.index('ret20'))
        rates = predict('C', fitted, self.data, everything(self.data))
        np.testing.assert_allclose(rates.target + rates.stop + rates.time, 1.0, atol=1e-12)
        again = fit('C', self.data, everything(self.data), 20)
        self.assertEqual(json.dumps(fitted), json.dumps(again))

    def test_the_json_alone_predicts_like_scikit_learn(self):
        from sklearn.linear_model import LogisticRegression
        from sklearn.preprocessing import StandardScaler

        rows = everything(self.data)
        fitted = json.loads(json.dumps(fit('C', self.data, rows, 20)))
        scaler = StandardScaler().fit(self.data.x)
        model = LogisticRegression(alpha=100.0, solver='lbfgs', max_iter=1000, tol=1e-6)
        model.fit(scaler.transform(self.data.x), self.data.label[:, TWENTY])
        expected = model.predict_proba(scaler.transform(self.data.x))
        rates = predict('C', fitted, self.data, rows)
        np.testing.assert_allclose(np.column_stack([rates.target, rates.stop, rates.time]), expected, rtol=0, atol=1e-12)
        avg = np.array(fitted['avgRByClass'])
        np.testing.assert_allclose(rates.avgR, expected @ avg, atol=1e-12)


if __name__ == '__main__':
    unittest.main()
