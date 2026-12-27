import contextlib
import hashlib
import io
import json
import tempfile
import unittest
import zipfile
from calendar import timegm
from datetime import date
from pathlib import Path
from unittest import mock

from research import download as dl
from swing.calendar import Calendar
from swing.http import SourceError
from swing.prices import INDEX, chart_url, nse_url

STOCKS = ('ALFA', 'BETA', 'GAMA')
CALENDAR = Calendar.load()
SESSIONS = CALENDAR.between('2025-01-01', '2025-03-31')
TODAY = SESSIONS[-1]
THIN = '2025-02-12'
INDEX_CSV = (
    'Company Name,Industry,Symbol,Series,ISIN Code\n'
    'Alfa Industries Ltd.,Capital Goods,ALFA,EQ,INE000A01011\n'
    'Beta Foods Ltd.,Fast Moving Consumer Goods,BETA,EQ,INE000B01012\n'
    'Gama Power Ltd.,Power,GAMA,EQ,INE000C01013\n'
).encode()


def close_of(symbol: str, i: int) -> float:
    return round(100 + 50 * STOCKS.index(symbol) + i * 0.5, 2) if symbol in STOCKS else round(20000 + i * 10.0, 2)


def stamp(day: str) -> int:
    return timegm(date.fromisoformat(day).timetuple()) + 4 * 3600  # 09:30 in India


def chart(symbol: str, skip=(), jump: str | None = None) -> bytes:
    days = [d for d in SESSIONS if d not in skip]
    closes = [close_of(symbol, SESSIONS.index(d)) for d in days]
    opens = [c * 1.3 if d == jump else c for d, c in zip(days, closes)]
    return json.dumps({'chart': {'result': [{
        'meta': {'gmtoffset': 19800},
        'timestamp': [stamp(d) for d in days],
        'indicators': {'quote': [{
            'open': opens, 'high': [max(o, c) + 1 for o, c in zip(opens, closes)],
            'low': [min(o, c) - 1 for o, c in zip(opens, closes)], 'close': closes,
            'volume': [1000] * len(days)}]}}], 'error': None}}).encode()


def nse_file(day: str, scale: dict | None = None) -> bytes:
    i = SESSIONS.index(day)
    price = {s: close_of(s, i) * (scale or {}).get(s, 1) for s in STOCKS}
    rows = ''.join(f'{day},CM,{s},EQ,{price[s]},{price[s] + 1},{price[s] - 1},{price[s]},900\n' for s in STOCKS)
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w') as archive:
        archive.writestr('bhav.csv', 'TradDt,Sgmt,TckrSymb,SctySrs,OpnPric,HghPric,LwPric,ClsPric,TtlTradgVol\n' + rows)
    return buffer.getvalue()


class Stop(Exception):
    pass


class FakeSite:
    """Yahoo, niftyindices and the NSE for three invented stocks."""

    def __init__(self, broken=(), stop_at=None, skip=None, jump=None, nse_missing=False, nse_scale=None):
        self.broken = set(broken)
        self.stop_at = stop_at
        self.skip = skip or {}
        self.jump = jump or {}
        self.nse_missing = nse_missing
        self.nse_scale = nse_scale
        self.urls = []

    def get(self, url: str) -> bytes:
        self.urls.append(url)
        if url == dl.INDEX_URL:
            return INDEX_CSV
        for symbol in (*STOCKS, INDEX):
            if url == chart_url(symbol, dl.RANGE):
                if symbol == self.stop_at:
                    raise Stop()
                if symbol in self.broken:
                    return b'<html>Will be right back</html>'
                return chart(symbol, self.skip.get(symbol, ()), self.jump.get(symbol))
        if 'nsearchives' in url:
            if self.nse_missing:
                raise SourceError(404)
            day = next(d for d in SESSIONS if nse_url(d) == url)
            return nse_file(day, self.nse_scale)
        raise AssertionError(f'unexpected request: {url}')


def no_requests(url: str) -> bytes:
    raise AssertionError(f'a complete cache made a request: {url}')


def run(folder: Path, site: FakeSite) -> dict:
    return dl.download(folder, TODAY, site.get, at_least=3)


class DownloadTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.folder = Path(self.temp.name) / 'cache'

    def test_a_stopped_run_resumes_where_it_stopped(self):
        with self.assertRaises(Stop):
            run(self.folder, FakeSite(stop_at='GAMA'))
        site = FakeSite()
        resumed = run(self.folder, site)
        self.assertEqual(site.urls, [chart_url('GAMA', dl.RANGE)])
        whole = dl.download(Path(self.temp.name) / 'whole', TODAY, FakeSite().get, at_least=3)
        self.assertEqual(resumed, whole)
        self.assertEqual(resumed['stocks'], list(STOCKS))
        self.assertEqual((resumed['asOf'], resumed['firstSession'], resumed['lastSession']),
                         (TODAY, SESSIONS[0], SESSIONS[-1]))

    def test_a_broken_chart_is_listed_not_saved_and_asked_for_again(self):
        manifest = run(self.folder, FakeSite(broken={'BETA'}))
        self.assertEqual(manifest['failed'], ['BETA'])
        self.assertEqual(manifest['stocks'], ['ALFA', 'GAMA'])
        self.assertFalse((self.folder / 'charts' / 'BETA.json').exists())
        site = FakeSite()
        manifest = run(self.folder, site)
        self.assertEqual(site.urls, [chart_url('BETA', dl.RANGE)])
        self.assertEqual(manifest['failed'], [])
        self.assertEqual(list(self.folder.glob('**/*.tmp')), [])

    def test_more_than_two_percent_failed_exits_with_1(self):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = dl.main(['--folder', str(self.folder), '--today', TODAY, '--at-least', '3'],
                           get=FakeSite(broken={'BETA'}).get)
        self.assertEqual(code, 1)
        self.assertIn('1 of 3 stocks failed', out.getvalue())
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(dl.main(['--folder', str(self.folder), '--today', TODAY, '--at-least', '3'],
                                     get=FakeSite().get), 0)

    def test_a_thin_session_is_filled_from_the_nse(self):
        site = FakeSite(skip={'ALFA': {THIN}})
        manifest = run(self.folder, site)
        self.assertEqual(manifest['filledSessions'], [THIN])
        self.assertEqual(sum(1 for url in site.urls if 'nsearchives' in url), 1)
        self.assertEqual(manifest['skippedFills'], [])
        quotes, index, sessions = dl.load(self.folder)
        self.assertEqual(sessions, SESSIONS)
        self.assertEqual(len(index), len(SESSIONS))
        filled = next(bar for bar in quotes['ALFA'].bars if bar.date == THIN)
        self.assertEqual((filled.close, filled.volume), (close_of('ALFA', SESSIONS.index(THIN)), 900))

    def test_a_fill_on_another_scale_is_left_out(self):
        # Yahoo adjusts for bonus issues, rights issues and demergers it does not list as splits.
        skip = {'ALFA': {THIN}, 'BETA': {THIN}}
        manifest = run(self.folder, FakeSite(skip=skip, nse_scale={'BETA': 2.0}))
        self.assertEqual(manifest['filledSessions'], [THIN])
        self.assertEqual(manifest['skippedFills'], [['BETA', THIN]])
        quotes, _, _ = dl.load(self.folder)
        self.assertIn(THIN, [bar.date for bar in quotes['ALFA'].bars])
        self.assertNotIn(THIN, [bar.date for bar in quotes['BETA'].bars])

    def test_a_thin_session_the_nse_does_not_know_stops_the_run(self):
        missing = {symbol: {THIN} for symbol in STOCKS}
        with self.assertRaisesRegex(dl.DownloadError, f'{THIN} is not a session. Correct engine/data/holidays.json.'):
            run(self.folder, FakeSite(skip=missing, nse_missing=True))

    def test_an_unknown_price_break_stops_the_run(self):
        with self.assertRaisesRegex(dl.DownloadError, 'BETA.*2025-03-03'):
            run(self.folder, FakeSite(jump={'BETA': '2025-03-03'}))

    def test_a_break_before_the_last_cut_does_not_stop_the_run(self):
        breaks = {'BETA': [('2025-03-10', 'cut')]}
        with mock.patch.object(dl, 'load_breaks', return_value=breaks):
            manifest = run(self.folder, FakeSite(jump={'BETA': '2025-03-03'}))
            quotes, _, _ = dl.load(self.folder)
        self.assertEqual(manifest['failed'], [])
        self.assertEqual(quotes['BETA'].bars[0].date, '2025-03-10')

    def test_a_complete_cache_makes_no_request(self):
        first = run(self.folder, FakeSite(skip={'ALFA': {THIN}}))
        (self.folder / 'check').mkdir()
        (self.folder / 'check' / 'other.json').write_text('{}')  # npm run check:prices keeps its files here
        again = dl.download(self.folder, TODAY, no_requests, at_least=3)
        self.assertEqual(again['fingerprint'], first['fingerprint'])
        self.assertEqual(again, first)
        self.assertEqual(sorted(first['sha256']), ['charts/ALFA.json', 'charts/BETA.json', 'charts/GAMA.json',
                                                  f'charts/{INDEX}.json', 'index.csv', f'nse/{THIN}.zip'])
        hashes = ''.join(sorted(first['sha256'].values()))
        self.assertEqual(first['fingerprint'], hashlib.sha256(hashes.encode()).hexdigest())


if __name__ == '__main__':
    unittest.main()
