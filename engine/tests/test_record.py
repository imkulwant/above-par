import unittest

from swing.record import FINAL, SIDE_COST, TOP, cost_r, day_average, month_of, pick, plan_id, profit_chance, update_plan
from swing.types import Bar, Outcome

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



DAYS = ['2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15', '2027-01-18', '2027-01-19',
        '2027-01-20', '2027-01-21']
PLAN = {'id': '2027-01-12-ALFA-5', 'symbol': 'ALFA', 'exchange': 'NSE', 'signalDate': '2027-01-11',
        'entryDate': '2027-01-12', 'hold': 5, 'rank': 1, 'limit': 405.0, 'stop': 380.0, 'target': 430.0,
        'profit': 0.47, 'par': 0.45, 'status': 'waiting'}


def bars(*rows, scale=1.0):
    """Bars from the entry session on, as open, high, low, close."""
    return {DAYS[1 + i]: Bar(DAYS[1 + i], *(x * scale for x in r), 1000) for i, r in enumerate(rows)}


WIN = [(403, 410, 400, 408), (408, 420, 404, 418), (418, 431, 415, 429)]


class UpdatePlanTest(unittest.TestCase):
    def update(self, found, upto, splits=(), breaks=()):
        return update_plan(PLAN, found, DAYS[: upto + 1], splits, breaks)

    def test_waiting(self):
        self.assertEqual(self.update({}, 0)['status'], 'waiting')

    def test_not_filled(self):
        p = self.update(bars((410, 415, 406, 412)), 1)
        self.assertEqual((p['status'], p['session']), ('not_filled', 1))

    def test_closed_at_the_target(self):
        p = self.update(bars(*WIN), 3)
        self.assertEqual((p['status'], p['fill'], p['exit'], p['exitReason'], p['r'], p['session'], p['exitDate']),
                         ('closed', 403, 430, 'target', 1.35, 3, DAYS[3]))
        for key in ('id', 'rank', 'limit', 'stop', 'target', 'profit', 'par'):
            self.assertEqual(p[key], PLAN[key])

    def test_open(self):
        p = self.update(bars(*WIN[:2]), 2)
        self.assertEqual((p['status'], p['session'], p['fill']), ('open', 2, 403))
        self.assertNotIn('exit', p)

    def test_a_bonus_issue(self):
        p = self.update(bars(*WIN, scale=0.5), 3, splits=[(DAYS[2], 2.0)])
        self.assertEqual((p['status'], p['fill'], p['exit'], p['r']), ('closed', 403, 430, 1.35))

    def test_a_cut_makes_it_void(self):
        p = self.update(bars(*WIN), 3, breaks=[(DAYS[2], 'cut')])
        self.assertEqual(p['status'], 'void')
        self.assertNotIn('r', p)

    def test_an_unknown_break_pauses_until_it_is_classified(self):
        paused = self.update(bars(*WIN), 3, breaks=[(DAYS[2], None)])
        self.assertEqual(paused['status'], 'paused')
        later = update_plan(paused, bars(*WIN), DAYS[:4], (), [(DAYS[2], 'real')])
        self.assertEqual((later['status'], later['r']), ('closed', 1.35))

    def test_a_break_after_the_exit(self):
        self.assertEqual(self.update(bars(*WIN), 4, breaks=[(DAYS[4], None)])['status'], 'closed')

    def test_a_final_plan_never_changes(self):
        closed = self.update(bars(*WIN), 3)
        self.assertEqual(FINAL, ('closed', 'not_filled', 'void'))
        self.assertIs(update_plan(closed, bars((300, 300, 300, 300)), DAYS, (), ()), closed)

    def test_day_average(self):
        won = Outcome('closed', 403, 430, DAYS[3], 'target', 1.35, 3)
        lost = Outcome('closed', 403, 383, DAYS[3], 'stop', -1.0, 3)
        missed = Outcome('not_filled', None, None, None, None, None, 1)
        average = day_average([(won, 0.06075), (lost, 0.06075), (missed, 0.06075)])
        self.assertAlmostEqual(average['averageR'], 0.11425)
        self.assertEqual(average['profitRate'], 0.5)
        self.assertIsNone(day_average([(missed, 0.06075)]))

    def test_month_of(self):
        self.assertEqual(month_of('2027-01-11'), 'record-2027-01')


if __name__ == '__main__':
    unittest.main()
