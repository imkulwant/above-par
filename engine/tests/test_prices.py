import io
import json
import unittest
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

from swing.prices import (
    INDEX,
    RATE,
    PriceError,
    chart_url,
    closes_on,
    last_trade_time,
    nse_url,
    parse_chart,
    parse_nse,
    parse_quotes,
)
from swing.types import Bar

FIXTURES = Path(__file__).parent / 'fixtures'


INDIA = timezone(timedelta(hours=5, minutes=30))


def at_915(day: str) -> int:
    """09:15 in India on day, as Yahoo's timestamps are."""
    return int(datetime.fromisoformat(f'{day}T09:15').replace(tzinfo=INDIA).timestamp())


def chart(rows, splits={}, dividends={}) -> bytes:
    """Yahoo's chart answer. rows: (date, open, high, low, close, volume)."""
    events = {
        'splits': {
            str(at_915(d)): {'date': at_915(d), 'numerator': float(n), 'denominator': float(m), 'splitRatio': f'{n}:{m}'}
            for d, (n, m) in splits.items()
        },
        'dividends': {str(at_915(d)): {'amount': a, 'date': at_915(d)} for d, a in dividends.items()},
    }
    quote = {k: [r[i] for r in rows] for i, k in enumerate(('open', 'high', 'low', 'close', 'volume'), start=1)}
    result = {
        'meta': {'gmtoffset': 19800, 'regularMarketTime': at_915(rows[-1][0]) if rows else 0},
        'timestamp': [at_915(r[0]) for r in rows],
        'indicators': {'quote': [quote]},
        'events': events,
    }
    return json.dumps({'chart': {'result': [result], 'error': None}}).encode()


ROWS = [
    ('2026-06-03', 300, 306, 297, 303, 1000),
    ('2026-06-04', 202, 205, 199, 204, 1500),
    ('2026-07-16', 210, 212, 205, 207, 1200),
]


def zipped(name: str) -> bytes:
    return nse_zip((FIXTURES / name).read_text())


def nse_zip(csv_text: str) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w') as archive:
        archive.writestr('BhavCopy_NSE_CM_0_0_0_20261224_F_0000.csv', csv_text)
    return buffer.getvalue()


class PricesTest(unittest.TestCase):
    def test_addresses(self):
        self.assertEqual(
            nse_url('2026-12-24'),
            'https://nsearchives.nseindia.com/content/cm/BhavCopy_NSE_CM_0_0_0_20261224_F_0000.csv.zip',
        )
        self.assertEqual(
            chart_url('M&M'),
            'https://query2.finance.yahoo.com/v8/finance/chart/M%26M.NS?range=2y&interval=1d&events=div%7Csplit',
        )
        self.assertNotIn('.NS', chart_url('SEKINR=X'))
        self.assertNotIn('.NS', chart_url('^NSEI'))

    def test_parse_chart_uses_the_exchange_day_and_leaves_out_empty_bars(self):
        body = (FIXTURES / 'chart_alfa.json').read_bytes()
        bars = parse_chart(body)
        self.assertEqual([b.date for b in bars], ['2026-12-22', '2026-12-24'])
        self.assertEqual(bars[0].close, 1215.8)
        self.assertEqual(bars[1].volume, 455000)
        self.assertEqual(last_trade_time(body), 1798106400)

    def test_parse_chart_leaves_out_a_day_of_one_price_without_trades(self):
        body = (FIXTURES / 'chart_alfa.json').read_text()
        body = body.replace('"open": [1210.0', '"open": [1215.8').replace('"high": [1222.5', '"high": [1215.8')
        body = body.replace('"low": [1205.1', '"low": [1215.8').replace('"volume": [412000', '"volume": [0')
        self.assertEqual([b.date for b in parse_chart(body.encode())], ['2026-12-24'])

    def test_parse_nse_keeps_series_eq(self):
        bars = parse_nse(nse_zip((FIXTURES / 'nse_day.csv').read_text()))
        self.assertEqual(sorted(bars), ['ALFA', 'BETA'])
        self.assertEqual(bars['ALFA'].close, 1234.5)
        self.assertEqual(bars['ALFA'].date, '2026-12-24')
        self.assertEqual(bars['BETA'].volume, 220000)

    def test_splits_and_dividends(self):
        q = parse_quotes(chart(ROWS, splits={'2026-06-04': (3, 2)}, dividends={'2026-07-16': 2.0}))
        self.assertEqual(q.splits, [('2026-06-04', 1.5)])  # numerator / denominator, new shares for one old
        self.assertEqual(q.dividends, [('2026-07-16', 2.0)])
        self.assertEqual(len(q.bars), 3)
        self.assertEqual(parse_chart(chart(ROWS)), parse_quotes(chart(ROWS)).bars)

    def test_prices_keep_four_decimals(self):
        self.assertEqual(parse_quotes(chart([('2026-01-05', 100.123456, 101, 99, 100, 10)])).bars[0].open, 100.1235)

    def test_impossible_bars_are_left_out(self):
        rows = [
            ('2026-01-05', 100, 101, 99, 100, 10),
            ('2026-01-06', None, 101, 99, 100, 10),  # a missing value
            ('2026-01-07', 0, 101, 99, 100, 10),  # a price of 0
            ('2026-01-08', 100, 101, -1, 100, 10),  # below 0
            ('2026-01-09', 100, 98, 99, 100, 10),  # high below low
        ]
        self.assertEqual([b.date for b in parse_quotes(chart(rows)).bars], ['2026-01-05'])

    def test_answers_without_prices_raise(self):
        error = json.dumps({'chart': {'result': None, 'error': {'code': 'Not Found', 'description': 'No data found'}}})
        empty = json.dumps({'chart': {'result': [], 'error': None}})
        for body in (error.encode(), empty.encode(), b'<!DOCTYPE html><html>Will be right back</html>'):
            with self.assertRaises(PriceError):
                parse_quotes(body)

    def test_both_nse_addresses(self):
        self.assertEqual(
            nse_url('2024-07-05'),
            'https://nsearchives.nseindia.com/content/historical/EQUITIES/2024/JUL/cm05JUL2024bhav.csv.zip',
        )
        self.assertTrue(nse_url('2024-07-08').endswith('/content/cm/BhavCopy_NSE_CM_0_0_0_20240708_F_0000.csv.zip'))

    def test_parse_nse_reads_the_old_format(self):
        self.assertEqual(parse_nse(zipped('nse_day_old.csv')), {'ALFA': Bar('2023-11-03', 382, 387.9, 344.3, 350.9, 1402598)})

    def test_closes_on_sessions(self):
        self.assertEqual(
            closes_on([Bar('2026-01-30', 1, 1, 1, 7.5, 0)], ['2026-01-29', '2026-01-30', '2026-02-01']), [7.5, 7.5, 7.5]
        )
        bars = [Bar('2026-01-05', 1, 1, 1, 10, 0), Bar('2026-01-07', 1, 1, 1, 12, 0)]
        self.assertEqual(closes_on(bars, ['2026-01-05', '2026-01-06', '2026-01-07', '2026-01-08']), [10, 10, 12, 12])

    def test_index_and_rate_are_not_stocks(self):
        self.assertEqual((INDEX, RATE), ('^NSEI', 'SEKINR=X'))
        self.assertIn('/chart/^NSEI?', chart_url(INDEX))
        self.assertIn('/chart/SEKINR=X?', chart_url(RATE))
