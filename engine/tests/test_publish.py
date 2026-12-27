import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from swing import publish
from swing.calendar import Calendar
from swing.publish import latest_file, market_info, prices_file, write_files
from swing.types import Bar

ROOT = Path(__file__).resolve().parents[2]
CALENDAR = Calendar.load()
SESSIONS = CALENDAR.between('2025-06-01', '2028-06-30')
HOLDS = ('5', '10', '20', '40', '60')
TIME_Q = [-0.95, -0.62, -0.41, -0.22, -0.05, 0.1, 0.28, 0.47, 0.7, 0.98, 1.45]


def odds(target=1 / 3, stop=0.4):
    return {'target': target, 'stop': stop, 'time': 1 - target - stop, 'timeQ': TIME_Q, 'avgR': 0.1234567,
            'se': 0.0111111}


MODEL = {'method': 'B', 'beatsPar': False, 'par': {h: odds(0.3, 0.4) for h in HOLDS}}


def row(symbol, close=1234.5, **extra):
    return {'symbol': symbol, 'name': f'{symbol.title()} Ltd', 'kind': 'stock', 'exchange': 'NSE', 'currency': 'INR',
            'industry': 'Power', 'close': close, 'atr': 31.3712, 'tick': 0.1, 'limit': 1250.1, 'stop': 1171.8,
            'target': 1328.6, 'setups': ['breakout_20d'], 'bandPct': 20.0, 'odds': {h: odds() for h in HOLDS},
            **extra}


def market(signal='2027-01-11', official='2027-12-31'):
    k = SESSIONS.index(signal)
    index = [20000.0 + i for i in range(k + 1)]
    return market_info(signal, SESSIONS, official, MODEL, 9.123456, index, 0.581234)


def price_row(symbol, count=300):
    days = SESSIONS[:count]
    return {'symbol': symbol, 'bars': [Bar(d, 100.123, 101.456, 99.1, 100.5, 1000) for d in days],
            'splits': [('2026-06-04', 1.5)], 'dividends': [('2026-07-01', 6.5)], 'breaks': []}


class MarketTest(unittest.TestCase):
    def test_dates(self):
        m = market()
        self.assertEqual(m['entryDate'], '2027-01-12')
        self.assertEqual(list(m['lastExitDate'].values()),
                         ['2027-01-18', '2027-01-25', '2027-02-09', '2027-03-09', '2027-04-09'])
        self.assertEqual(list(m['lastExitDate']), list(HOLDS))

    def test_sessions(self):
        m = market()
        k = SESSIONS.index('2027-01-11')
        self.assertEqual(m['sessions'], SESSIONS[k - 249 : k + 66])
        self.assertEqual(len(m['sessions']), 315)

    def test_provisional(self):
        self.assertEqual(market(official='2027-03-31')['provisionalFrom'], CALENDAR.after('2027-03-31', 1))
        self.assertNotIn('provisionalFrom', market())

    def test_rounding(self):
        m = market()
        self.assertEqual(m['perSek'], 9.1235)
        self.assertEqual(m['shareAbove200d'], 0.5812)
        self.assertEqual((m['method'], m['beatsPar'], m['indexAbove200d']), ('B', False, True))
        par = m['par']['20']
        self.assertEqual(par['target'] + par['stop'] + par['time'], 1)


class LatestTest(unittest.TestCase):
    def test_a_row_needs_prices_on_its_tick(self):
        with self.assertRaises(ValueError):
            latest_file(market(), 1, [row('ALFA', tick=None)], [], True, True)
        with self.assertRaises(ValueError):
            latest_file(market(), 1, [row('ALFA', limit=1250.15)], [], True, True)

    def test_rounding(self):
        out = latest_file(market(), 1, [row('ALFA', close=1234.5678)], [], True, True)['rows'][0]
        self.assertEqual((out['close'], out['atr']), (1234.57, 31.37))
        o = out['odds']['20']
        self.assertEqual((o['target'], o['stop'], o['avgR'], o['se']), (0.3333, 0.4, 0.1235, 0.0111))
        self.assertEqual(o['target'] + o['stop'] + o['time'], 1)
        self.assertEqual(o['time'], 0.2667)


class PricesTest(unittest.TestCase):
    def test_250_bars_at_most(self):
        out = prices_file([price_row('ALFA'), {**price_row('BETA', 120), 'leftOn': '2026-11-02'}])['rows']
        self.assertEqual((len(out[0]['bars']), len(out[0]['sessions'])), (250, 250))
        self.assertEqual(out[0]['sessions'][-1], SESSIONS[299])
        self.assertEqual(out[0]['bars'][0], [100.12, 101.46, 99.1, 100.5, 1000])
        self.assertIsInstance(out[0]['bars'][0][4], int)
        self.assertEqual(out[0]['splits'], [{'date': '2026-06-04', 'ratio': 1.5}])
        self.assertEqual(out[1]['leftOn'], '2026-11-02')
        self.assertNotIn('leftOn', out[0])


class WriteTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.raw = Path(self.temp.name)
        self.files = {
            'latest': latest_file(market(), 3, [row('ALFA'), row('BETA'), row('GAMA')], [], True, True),
            'prices': prices_file([price_row(s) for s in ('ALFA', 'BETA', 'GAMA')]),
            'record-2027-01': {'plans': [], 'days': []},
        }

    def test_a_failure_leaves_every_old_file_complete(self):
        write_files(self.raw, self.files)
        before = {p.name: p.read_bytes() for p in self.raw.iterdir()}
        real = publish._write_temporary
        calls = []

        def failing(path, value):
            calls.append(path.name)
            if len(calls) == 3:
                raise OSError('disk full')
            return real(path, value)

        changed = {name: {**value, 'extra': 1} if name != 'prices' else value for name, value in self.files.items()}
        with mock.patch.object(publish, '_write_temporary', failing), self.assertRaises(OSError):
            write_files(self.raw, changed)
        self.assertEqual({p.name: p.read_bytes() for p in self.raw.iterdir()}, before)

    def test_latest_is_replaced_last(self):
        order = []
        with mock.patch.object(publish.os, 'replace', side_effect=lambda a, b: order.append(Path(b).name)):
            write_files(self.raw, self.files)
        self.assertEqual(order[-1], 'latest.json')

    @unittest.skipUnless(shutil.which('node'), 'needs node')
    def test_the_app_accepts_the_files(self):
        write_files(self.raw, self.files)
        done = subprocess.run(['node', 'scripts/check-data.ts', str(self.raw)], cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(done.returncode, 0, done.stderr)


if __name__ == '__main__':
    unittest.main()
