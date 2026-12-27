import unittest

from swing.record import SIDE_COST, TOP, cost_r, pick, plan_id, profit_chance

HOLDS = ('5', '10', '20', '40', '60')
TIME_Q = [-0.95, -0.62, -0.41, -0.22, -0.05, 0.1, 0.28, 0.47, 0.7, 0.98, 1.45]
ODDS = {'target': 0.33, 'stop': 0.4, 'time': 0.27, 'timeQ': TIME_Q, 'avgR': 0.127, 'se': 0.011}
PAR = {'target': 0.32, 'stop': 0.42, 'time': 0.26, 'timeQ': [q - 0.02 for q in TIME_Q], 'avgR': 0.086, 'se': 0.004}
SYMBOLS = ['ALFA', 'BETA', 'GAMA', 'DELT', 'EPSI', 'ZETA', 'ETA', 'THETA', 'IOTA', 'KAPA', 'LAMB', 'MU']


def row(symbol, target=0.33, avg=0.127, **extra):
    odds = {**ODDS, 'target': target, 'stop': 0.73 - target, 'avgR': avg}
    return {'symbol': symbol, 'limit': 1012.5, 'stop': 950.0, 'target': 1075.0, 'atr': 25.0, 'odds': {h: odds for h in HOLDS}, **extra}


class ChanceTest(unittest.TestCase):
    def test_cost_in_r(self):
        self.assertEqual((SIDE_COST, TOP), (0.0015, 10))
        self.assertAlmostEqual(cost_r(1012.5, 25), 0.06075)

    def test_the_apps_numbers(self):
        self.assertAlmostEqual(profit_chance(ODDS, 0.06075), 0.472065, 6)
        self.assertAlmostEqual(profit_chance(PAR, 0.06075), 0.453337, 6)
        self.assertAlmostEqual(profit_chance(ODDS, 0.051172), 0.473789, 6)
        self.assertEqual(profit_chance(ODDS, -2), 0.33 + 0.27)
        self.assertEqual(profit_chance(ODDS, 1.45), 0.33)

    def test_plan_id(self):
        self.assertEqual(plan_id('2027-01-12', 'ALFA', 20), '2027-01-12-ALFA-20')


class PickTest(unittest.TestCase):
    def test_ten_plans_for_each_holding_time(self):
        rows = [row(s, target=0.30 + 0.002 * i) for i, s in enumerate(SYMBOLS)]
        plans = pick(rows, {h: PAR for h in HOLDS}, '2027-01-11', '2027-01-12')
        self.assertEqual(len(plans), 50)
        twenty = [p for p in plans if p['hold'] == 20]
        self.assertEqual([p['rank'] for p in twenty], list(range(1, 11)))
        self.assertEqual(twenty[0]['symbol'], 'MU')
        self.assertEqual(twenty[0]['id'], '2027-01-12-MU-20')
        self.assertEqual({p['status'] for p in plans}, {'waiting'})
        self.assertEqual(list(twenty[0]), ['id', 'symbol', 'exchange', 'signalDate', 'entryDate', 'hold', 'rank',
                                           'limit', 'stop', 'target', 'profit', 'par', 'status'])
        self.assertEqual(twenty[0]['par'], 0.4533)
        self.assertEqual(twenty[0]['profit'], round(twenty[0]['profit'], 4))

    def test_ties_go_by_average_then_symbol(self):
        rows = [row('GAMA', avg=0.1), row('BETA', avg=0.2), row('ALFA', avg=0.1)]
        plans = [p for p in pick(rows, {h: PAR for h in HOLDS}, '2027-01-11', '2027-01-12') if p['hold'] == 5]
        self.assertEqual([p['symbol'] for p in plans], ['BETA', 'ALFA', 'GAMA'])

    def test_a_row_with_an_old_price_is_never_picked(self):
        rows = [row('ALFA', target=0.5, oldSignalDate='2027-01-08'), row('BETA')]
        plans = pick(rows, {h: PAR for h in HOLDS}, '2027-01-11', '2027-01-12')
        self.assertEqual({p['symbol'] for p in plans}, {'BETA'})


if __name__ == '__main__':
    unittest.main()
