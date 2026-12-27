import contextlib
import io
import json
import tempfile
import unittest
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

from swing import scan
from swing.http import SourceError
from swing.prices import nse_url

INDIA = timezone(timedelta(hours=5, minutes=30))
SYMBOLS = [f'SYM{chr(65 + i)}{chr(65 + i)}' for i in range(25)]  # SYMAA ... SYMYY
DAYS = [(1797911100, '2026-12-22'), (1797997500, '2026-12-23'), (1798083900, '2026-12-24')]


def close_of(symbol: str, day: int) -> float:
    return round(500 + 37.25 * SYMBOLS.index(symbol) + day * 1.5, 2)


def chart(symbol: str) -> bytes:
    closes = [close_of(symbol, i) for i in range(3)]
    return json.dumps({'chart': {'result': [{
        'meta': {'regularMarketTime': 1798106400, 'gmtoffset': 19800},
        'timestamp': [t for t, _ in DAYS],
        'indicators': {'quote': [{
            'open': closes, 'high': [c + 5 for c in closes], 'low': [c - 5 for c in closes],
            'close': closes, 'volume': [1000, 2000, 3000]}]}}], 'error': None}}).encode()


def nse_file(day: int = 2) -> bytes:
    header = 'TradDt,Sgmt,TckrSymb,SctySrs,OpnPric,HghPric,LwPric,ClsPric,TtlTradgVol\n'
    rows = ''.join(
        f'{DAYS[day][1]},CM,{s},EQ,{close_of(s, day)},{close_of(s, day) + 5},{close_of(s, day) - 5},{close_of(s, day)},3000\n'
        for s in SYMBOLS)
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w') as archive:
        archive.writestr('bhav.csv', header + rows)
    return buffer.getvalue()


class FakeSite:
    def __init__(self, missing=(), nse_down=False):
        self.missing = set(missing)
        self.nse_down = nse_down
        self.urls = []

    def get(self, url: str) -> bytes:
        self.urls.append(url)
        if '/v8/finance/chart/' in url:
            name = url.split('/chart/')[1].split('?')[0].replace('.NS', '')
            if name in self.missing:
                raise SourceError(404)
            if name in SYMBOLS:
                return chart(name)
            return chart(SYMBOLS[0])  # the exchange rate
        if 'BhavCopy' in url:
            if self.nse_down:
                raise SourceError(0)
            day = 2 if '20261224' in url else 1
            return nse_file(day)
        return b'{}'


class SignalDayTest(unittest.TestCase):
    def test_the_most_common_date(self):
        self.assertEqual(scan.signal_day(['2026-12-24', '2026-12-23', '2026-12-24']), '2026-12-24')


class RunTest(unittest.TestCase):
    def setUp(self):
        self.raw = Path(tempfile.mkdtemp())
        patch = mock.patch.object(scan, 'PROBE', SYMBOLS)
        patch.start()
        self.addCleanup(patch.stop)

    def run_scan(self, when: str, site: FakeSite):
        out = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
            code = scan.run(self.raw, datetime.fromisoformat(when), site.get)
        return code, out.getvalue()

    def probe(self):
        return json.loads((self.raw / 'probe.json').read_text())

    def test_after_the_close_it_publishes_25_rows(self):
        site = FakeSite()
        code, out = self.run_scan('2026-12-24T17:17:00+05:30', site)
        self.assertEqual(code, 0)
        probe = self.probe()
        self.assertEqual(probe['signalDate'], '2026-12-24')
        self.assertEqual(len(probe['rows']), 25)
        self.assertEqual(probe['rows'][0], {'symbol': 'SYMAA', 'close': 503.0, 'nseClose': 503.0})
        names = [s['name'] for s in probe['sources']]
        self.assertEqual(names, ['yahoo_prices', 'yahoo_fx', 'yahoo_companies', 'nse_prices', 'nse_index', 'nse_results'])
        self.assertTrue(all(s['ok'] for s in probe['sources']))
        self.assertIn(nse_url('2026-12-24'), site.urls)
        self.assertIn('NSE check: 25 of 25 within 0.5%', out)

    def test_before_four_the_bar_of_the_day_is_ignored(self):
        code, _ = self.run_scan('2026-12-24T15:00:00+05:30', FakeSite())
        self.assertEqual(code, 0)
        probe = self.probe()
        self.assertEqual(probe['signalDate'], '2026-12-23')
        self.assertEqual(probe['rows'][0]['close'], close_of('SYMAA', 1))

    def test_the_second_run_of_the_day_changes_nothing(self):
        self.run_scan('2026-12-24T17:17:00+05:30', FakeSite())
        before = (self.raw / 'probe.json').read_bytes()
        code, out = self.run_scan('2026-12-24T20:17:00+05:30', FakeSite())
        self.assertEqual(code, 0)
        self.assertEqual((self.raw / 'probe.json').read_bytes(), before)
        self.assertIn('already published: 2026-12-24', out)
        self.assertIn('prices changed since then: 0 of 25', out)

    def test_without_the_nse_it_publishes_unchecked(self):
        code, out = self.run_scan('2026-12-24T17:17:00+05:30', FakeSite(nse_down=True))
        self.assertEqual(code, 0)
        probe = self.probe()
        self.assertTrue(all(row['nseClose'] is None for row in probe['rows']))
        nse = next(s for s in probe['sources'] if s['name'] == 'nse_prices')
        self.assertEqual((nse['ok'], nse['status']), (False, 0))
        self.assertIn('NSE check: not available', out)

    def test_eight_missing_stocks_stop_it_and_seven_do_not(self):
        code, out = self.run_scan('2026-12-24T17:17:00+05:30', FakeSite(missing=SYMBOLS[:8]))
        self.assertEqual(code, 1)
        self.assertFalse((self.raw / 'probe.json').exists())
        self.assertIn('8 of 25', out)

        code, _ = self.run_scan('2026-12-24T17:17:00+05:30', FakeSite(missing=SYMBOLS[:7]))
        self.assertEqual(code, 0)
        self.assertEqual(len(self.probe()['rows']), 18)

    def test_the_output_names_no_stock_and_no_price(self):
        _, out = self.run_scan('2026-12-24T17:17:00+05:30', FakeSite(missing=SYMBOLS[:2]))
        for symbol in SYMBOLS:
            self.assertNotIn(symbol, out)
        for symbol in SYMBOLS:
            for day in range(3):
                self.assertNotIn(f'{close_of(symbol, day)}', out)
