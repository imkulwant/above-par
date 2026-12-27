"""90 evenings in a row with invented prices: the record stays right over time."""

import contextlib
import gzip
import io
import json
import math
import tempfile
import unittest
from datetime import datetime
from pathlib import Path

from swing import scan
from swing.prices import parse_quotes
from swing.record import FINAL
from swing.trade import follow
from swing.types import Bar, Plan
from tests.fakes import FakeWeb
from tests.make_sim_fixture import FILE, RUNS
from tests.test_scan import MODEL

BREAK_DAY = 30
CUT_DAY = 35
HOLIDAY_DAY = 45
HOLDS = (5, 10, 20, 40, 60)
FIXED = ('id', 'symbol', 'exchange', 'signalDate', 'entryDate', 'hold', 'rank', 'limit', 'stop', 'target', 'profit',
         'par')


def bars_of(rows, sessions):
    return [Bar(d, *r) for d, r in zip(sessions, rows) if r is not None]


class SimulationTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        data = json.loads(gzip.decompress(FILE.read_bytes()))
        sessions, first = data['sessions'], data['firstRun']
        cls.days = sessions[first : first + RUNS]
        cls.index = bars_of(data['index'], sessions)
        broken = cls.days[BREAK_DAY]
        cls.stocks, cls.splits = {}, {}
        for symbol, stock in data['stocks'].items():
            bars = bars_of(stock['bars'], sessions)
            if symbol == 'BETA':           # opens 30% lower from the break on
                bars = [b._replace(open=round(b.open * 0.7, 2), high=round(b.high * 0.7, 2),
                                   low=round(b.low * 0.7, 2), close=round(b.close * 0.7, 2))
                        if b.date >= broken else b for b in bars]
            cls.stocks[symbol] = bars
            cls.splits[symbol] = [tuple(s) for s in stock['splits']]

        temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(temp.cleanup)
        root = Path(temp.name)
        raw, model, breaks = root / 'raw', root / 'model.json', root / 'breaks.json'
        model.write_text(json.dumps(MODEL))
        breaks.write_text('[]')
        cls.raw = raw
        cls.history = []          # after each evening: (code, log, record files, latest)
        for i, day in enumerate(cls.days):
            if i == CUT_DAY:
                breaks.write_text(json.dumps([{'symbol': 'BETA', 'date': broken, 'kind': 'cut', 'why': 'invented',
                                               'source': 'https://example.com'}]))
            holiday = {cls.days[HOLIDAY_DAY]} if i >= HOLIDAY_DAY else set()
            web = cls.web(day, holiday)
            out = io.StringIO()
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
                code = scan.run(raw, datetime.fromisoformat(f'{day}T18:00:00+05:30'), web.get, at_least=10,
                                breaks=breaks, model=model)
            records = {p.name: json.loads(p.read_text()) for p in sorted(raw.glob('record-*.json'))}
            files = {p.name: p.read_bytes() for p in sorted(raw.glob('*.json'))}
            cls.history.append((code, out.getvalue(), records, files))
        cls.final_web = cls.web(cls.days[-1], {cls.days[HOLIDAY_DAY]})

    @classmethod
    def web(cls, day, holiday):
        return FakeWeb(cls.stocks, cls.index, day, splits=cls.splits, holiday=holiday, events=[])

    def plans(self, step=-1):
        return [p for record in self.history[step][2].values() for p in record['plans']]

    def test_every_evening_ran(self):
        for i, (code, log, _, _) in enumerate(self.history):
            self.assertEqual(code, 0, f'evening {i}: {log}')

    def test_outcomes_equal_follow_on_the_full_bars(self):
        latest = json.loads(self.history[-1][3]['latest.json'])
        sessions = [d for d in latest['markets']['NSE']['sessions'] if d <= self.days[-1]]
        checked = 0
        for plan in self.plans():
            if plan['status'] in ('void', 'paused'):
                continue
            body = self.final_web.get(f'https://query1.finance.yahoo.com/v8/finance/chart/{plan["symbol"]}.NS')
            quotes = parse_quotes(body)
            found = {b.date: b for b in quotes.bars}
            ratio = math.prod(r for d, r in quotes.splits if d > plan['signalDate'])
            atr = (plan['target'] - plan['stop']) / 5
            rule = Plan(plan['limit'] / ratio, plan['stop'] / ratio, plan['target'] / ratio, atr / ratio, plan['hold'])
            outcome = follow(rule, [found.get(d) for d in sessions if d >= plan['entryDate']])
            self.assertEqual(plan['status'], outcome.status, plan['id'])
            if outcome.status != 'waiting':
                self.assertEqual(plan['session'], outcome.session, plan['id'])
            if outcome.fill is not None:
                self.assertEqual(plan['fill'], round(outcome.fill * ratio, 2), plan['id'])
            if outcome.status == 'closed':
                self.assertEqual((plan['exit'], plan['exitDate'], plan['exitReason'], plan['r']),
                                 (round(outcome.exit * ratio, 2), outcome.exit_date, outcome.reason,
                                  round(outcome.r, 4)), plan['id'])
            checked += 1
        self.assertGreater(checked, 3000)

    def test_every_hold_has_closed_and_not_filled_plans(self):
        for hold in HOLDS:
            found = {p['status'] for p in self.plans() if p['hold'] == hold}
            self.assertTrue({'closed', 'not_filled'} <= found, f'hold {hold}: {found}')

    def test_published_values_never_change(self):
        seen: dict[str, dict] = {}
        for i in range(len(self.history)):
            now = {p['id']: p for p in self.plans(i)}
            for plan_id, old in seen.items():
                self.assertIn(plan_id, now, f'evening {i}')
                new = now[plan_id]
                self.assertEqual({k: new[k] for k in FIXED}, {k: old[k] for k in FIXED}, f'evening {i}')
                if old['status'] in FINAL:
                    self.assertEqual(new, old, f'evening {i}')
            seen = now

    def test_a_break_pauses_and_a_cut_voids(self):
        broken = self.days[BREAK_DAY]

        def beta(step):
            return [p for p in self.plans(step) if p['symbol'] == 'BETA' and p['signalDate'] < broken]

        before = {p['id'] for p in beta(BREAK_DAY - 1) if p['status'] not in FINAL}
        self.assertTrue(before)
        for step in range(BREAK_DAY, CUT_DAY):
            self.assertEqual({p['status'] for p in beta(step) if p['id'] in before}, {'paused'})
        for step in range(CUT_DAY, RUNS):
            self.assertEqual({p['status'] for p in beta(step) if p['id'] in before}, {'void'})

    def test_the_late_holiday(self):
        code, log, _, files = self.history[HOLIDAY_DAY]
        self.assertIn('treated as a holiday', log)
        self.assertEqual(files, self.history[HOLIDAY_DAY - 1][3])
        latest = json.loads(self.history[HOLIDAY_DAY + 1][3]['latest.json'])
        self.assertEqual(latest['markets']['NSE']['signalDate'], self.days[HOLIDAY_DAY + 1])
        self.assertNotIn(self.days[HOLIDAY_DAY], latest['markets']['NSE']['sessions'])

    def test_one_average_for_each_finished_day_and_hold(self):
        latest = json.loads(self.history[-1][3]['latest.json'])
        sessions = [d for d in latest['markets']['NSE']['sessions'] if d <= self.days[-1]]
        last = len(sessions) - 1
        averages = [d for record in self.history[-1][2].values() for d in record['days']]
        keys = [(d['signalDate'], d['hold']) for d in averages]
        self.assertEqual(len(keys), len(set(keys)))
        signal_days = {p['signalDate'] for p in self.plans()}
        finished = [(day, hold) for day in signal_days for hold in HOLDS
                    if last - sessions.index(day) >= hold + 5]
        self.assertTrue(finished)
        for key in finished:
            self.assertIn(key, keys)


if __name__ == '__main__':
    unittest.main()
