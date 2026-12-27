import io
import unittest
import zipfile
from pathlib import Path

from swing.prices import chart_url, last_trade_time, nse_url, parse_chart, parse_nse

FIXTURES = Path(__file__).parent / 'fixtures'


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
