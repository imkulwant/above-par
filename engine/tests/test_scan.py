import contextlib
import io
import json
import shutil
import subprocess
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from swing import scan
from swing.calendar import Calendar
from tests.fakes import SYMBOLS, FakeWeb, market

ROOT = Path(__file__).resolve().parents[2]
FIXTURES = Path(__file__).parent / 'fixtures'
INDIA = timezone(timedelta(hours=5, minutes=30))
CALENDAR = Calendar.load()
STOCKS, INDEX = market('2025-09-01', '2027-08-31')
DAY = '2027-01-11'
HOLDS = ('5', '10', '20', '40', '60')


def odds(target=0.32, stop=0.42):
    return {'target': target, 'stop': stop, 'time': round(1 - target - stop, 10),
            'timeQ': [-0.9 + 0.2 * i for i in range(11)], 'avgR': 0.05, 'se': 0.01}


MODEL = {'schemaVersion': 1, 'method': 'B', 'beatsPar': False, 'trainedTo': '2026-11-26',
         'par': {h: odds() for h in HOLDS},
         'setups': {name: {h: {**odds(0.34, 0.40), 'n': 1000} for h in HOLDS}
                    for name in ('breakout_20d', 'bull_flag', 'oversold', 'oversold_bounce', 'reclaim_ma20')},
         'regression': None}


def evening(day: str) -> datetime:
    return datetime.fromisoformat(f'{day}T18:00:00+05:30')


class ScanTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.raw = root / 'raw'
        self.model = root / 'model.json'
        self.model.write_text(json.dumps(MODEL))
        self.breaks = root / 'breaks.json'
        self.breaks.write_text('[]')

    def run_on(self, day, web, now=None):
        out = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
            code = scan.run(self.raw, now or evening(day), web.get, at_least=10, breaks=self.breaks, model=self.model)
        return code, out.getvalue()

    def web(self, until=DAY, **switches):
        return FakeWeb(STOCKS, INDEX, until, **switches)

    def files(self):
        return {p.name: p.read_bytes() for p in sorted(self.raw.glob('*.json'))} if self.raw.exists() else {}

    def latest(self):
        return json.loads((self.raw / 'latest.json').read_text())

    def prices(self):
        return {r['symbol']: r for r in json.loads((self.raw / 'prices.json').read_text())['rows']}

    def record(self, month='2027-01'):
        return json.loads((self.raw / f'record-{month}.json').read_text())

    def test_a_normal_evening(self):
        self.raw.mkdir()
        (self.raw / 'probe.json').write_text('{}')
        code, log = self.run_on(DAY, self.web())
        self.assertEqual(code, 0, log)
        self.assertFalse((self.raw / 'probe.json').exists())
        latest = self.latest()
        self.assertEqual((latest['scanned'], latest['markets']['NSE']['signalDate']), (20, DAY))
        self.assertEqual(len(latest['rows']), 20)
        self.assertTrue(latest['checkedWithExchange'] and latest['resultsChecked'])
        self.assertEqual(len(self.record()['plans']), 50)
        self.assertRegex(log, rf'^{DAY}: scanned 20, published 20, failed 0 \(\), exchange yes, results yes, '
                              r'method B, \d+ s\n$')
        if shutil.which('node'):
            done = subprocess.run(['node', 'scripts/check-data.ts', str(self.raw)], cwd=ROOT,
                                  capture_output=True, text=True)
            self.assertEqual(done.returncode, 0, done.stderr)

    def test_the_same_evening_again_changes_nothing(self):
        self.run_on(DAY, self.web())
        before = self.files()
        web = self.web()
        code, log = self.run_on(DAY, web)
        self.assertEqual((code, web.urls), (0, []))
        self.assertIn(f'already published: {DAY}', log)
        self.assertEqual(self.files(), before)

    def test_a_sunday_and_a_holiday(self):
        for published, day in (('2027-01-22', '2027-01-24'), ('2027-01-25', '2027-01-26')):   # Sunday, Republic Day
            self.run_on(published, self.web(published))
            before = self.files()
            web = self.web(published)
            code, log = self.run_on(day, web)
            self.assertEqual((code, web.urls), (0, []))
            self.assertIn(f'already published: {published}', log)
            self.assertEqual(self.files(), before)

    def test_a_late_holiday(self):
        self.run_on('2027-01-08', self.web('2027-01-08'))
        before = self.files()
        code, log = self.run_on(DAY, self.web(holiday={DAY}))
        self.assertEqual(code, 0)
        self.assertIn('treated as a holiday', log)
        self.assertEqual(self.files(), before)
        # Yahoo with one price and volume 0 is no trading either: the same.
        flat = {s: [b._replace(open=b.close, high=b.close, low=b.close, volume=0) if b.date == DAY else b
                    for b in bars] for s, bars in STOCKS.items()}
        index = [b._replace(volume=0, open=b.close, high=b.close, low=b.close) for b in INDEX if b.date != DAY]
        code, log = self.run_on(DAY, _FlatWeb(flat, index, DAY))
        self.assertEqual(code, 0, log)
        self.assertIn('treated as a holiday', log)
        self.assertEqual(self.files(), before)

    def test_yahoo_misses_the_day_and_the_nse_has_it(self):
        code, log = self.run_on(DAY, self.web(yahoo_missing={DAY}))
        self.assertEqual(code, 0, log)
        self.assertEqual(self.latest()['markets']['NSE']['signalDate'], DAY)
        self.assertEqual(len(self.latest()['rows']), 20)
        self.assertEqual(self.prices()['ALFA']['sessions'][-1], DAY)

    def test_a_fill_on_another_scale_is_left_out(self):
        # Yahoo lacks the day for every stock, and the NSE's ALFA of that day is 4 times too high, as when
        # Yahoo adjusts for a bonus it does not list as a split (docs/DECISIONS.md, row 15).
        thin = '2027-01-05'
        code, log = self.run_on(DAY, self.web(yahoo_missing={thin}, nse_scale={'ALFA': (thin, 4.0)}))
        self.assertEqual(code, 0, log)
        latest = self.latest()
        self.assertEqual(latest['failed'], [])
        self.assertIn('ALFA', [r['symbol'] for r in latest['rows']])
        prices = self.prices()
        self.assertNotIn(thin, prices['ALFA']['sessions'])
        self.assertEqual(prices['ALFA']['breaks'], [])
        self.assertIn(thin, prices['BETA']['sessions'])

    def test_the_evening_after_a_late_holiday(self):
        self.run_on('2027-01-08', self.web('2027-01-08'))
        self.run_on(DAY, self.web(holiday={DAY}))
        code, log = self.run_on('2027-01-12', self.web('2027-01-12', holiday={DAY}))
        self.assertEqual(code, 0, log)
        self.assertNotIn(DAY, self.latest()['markets']['NSE']['sessions'])
        opened = [p for p in self.record()['plans'] if p['signalDate'] == '2027-01-08' and p['status'] == 'open']
        self.assertTrue(opened)
        self.assertEqual({p['session'] for p in opened}, {1})     # 2027-01-12 only; the holiday did not count

    def test_six_of_twenty_without_a_price_still_publish(self):
        self.run_on('2027-01-08', self.web('2027-01-08'))
        code, log = self.run_on(DAY, self.web(no_answer=SYMBOLS[:6]))
        self.assertEqual(code, 0, log)
        old = [r for r in self.latest()['rows'] if r.get('oldSignalDate')]
        self.assertEqual(sorted(r['symbol'] for r in old), sorted(SYMBOLS[:6]))
        self.assertEqual({r['oldSignalDate'] for r in old}, {'2027-01-08'})
        before = self.files()
        code, log = self.run_on('2027-01-12', self.web('2027-01-12', no_answer=SYMBOLS[:7]))
        self.assertEqual(code, 1)
        self.assertEqual(self.files(), before)

    def test_the_nse_is_not_reachable(self):
        code, log = self.run_on(DAY, self.web(down={'nse'}))
        self.assertEqual(code, 0, log)
        self.assertFalse(self.latest()['checkedWithExchange'])
        self.assertIn('exchange no', log)

    def test_the_results_calendar_is_off(self):
        code, _ = self.run_on(DAY, self.web(down={'events'}))
        self.assertEqual(code, 0)
        self.assertFalse(self.latest()['resultsChecked'])
        self.assertFalse(any('resultsOn' in r for r in self.latest()['rows']))
        self.run_on('2027-01-12', self.web('2027-01-12'))
        alfa = next(r for r in self.latest()['rows'] if r['symbol'] == 'ALFA')
        self.assertEqual(alfa['resultsOn'], '2027-01-28')

    def test_a_new_price_break_is_paused(self):
        self.run_on('2027-01-08', self.web('2027-01-08'))
        symbol = next(p['symbol'] for p in self.record()['plans'] if p['hold'] == 60)
        broken = {s: [b._replace(open=round(b.open * 0.75, 2), high=round(b.high * 0.75, 2),
                                 low=round(b.low * 0.75, 2), close=round(b.close * 0.75, 2))
                      if s == symbol and b.date >= DAY else b for b in bars] for s, bars in STOCKS.items()}
        code, log = self.run_on(DAY, FakeWeb(broken, INDEX, DAY))
        self.assertEqual(code, 0, log)
        latest = self.latest()
        self.assertIn({'symbol': symbol, 'reason': 'price_break'}, latest['failed'])
        self.assertNotIn(symbol, [r['symbol'] for r in latest['rows']])
        self.assertEqual(self.prices()[symbol]['breaks'], [DAY])
        plans = [p for p in self.record()['plans'] if p['symbol'] == symbol and p['signalDate'] == '2027-01-08']
        self.assertTrue(plans and all(p['status'] == 'paused' for p in plans))
        # Marked as a real move, the stock is published again and nothing is paused.
        self.breaks.write_text(json.dumps([{'symbol': symbol, 'date': DAY, 'kind': 'real', 'why': 'invented',
                                            'source': 'https://example.com'}]))
        code, log = self.run_on('2027-01-12', FakeWeb(broken, INDEX, '2027-01-12'))
        self.assertEqual(code, 0, log)
        self.assertIn(symbol, [r['symbol'] for r in self.latest()['rows']])
        self.assertEqual(self.prices()[symbol]['breaks'], [])
        plans = [p for p in self.record()['plans'] if p['symbol'] == symbol and p['signalDate'] == '2027-01-08']
        self.assertNotIn('paused', {p['status'] for p in plans})

    def test_a_difference_from_the_nse(self):
        code, _ = self.run_on(DAY, self.web(nse_changes={'ALFA': 1.006, 'BETA': 1.004}))
        self.assertEqual(code, 0)
        latest = self.latest()
        self.assertIn({'symbol': 'ALFA', 'reason': 'mismatch'}, latest['failed'])
        self.assertIn('BETA', [r['symbol'] for r in latest['rows']])
        self.assertNotIn('ALFA', [r['symbol'] for r in latest['rows']])
        self.assertLess(self.prices()['ALFA']['sessions'][-1], DAY)

    def test_a_stock_that_left_the_list(self):
        self.run_on('2027-01-08', self.web('2027-01-08'))
        members = [s for s in SYMBOLS if s != 'ZETA']
        self.run_on(DAY, self.web(members=members))
        self.assertNotIn('ZETA', [r['symbol'] for r in self.latest()['rows']])
        self.assertEqual(self.prices()['ZETA']['leftOn'], DAY)
        later = CALENDAR.after(DAY, 66)
        code, log = self.run_on(later, self.web(later, members=members))
        self.assertEqual(code, 0, log)
        self.assertNotIn('ZETA', self.prices())

    def run_into(self, folder, day, web):
        self.raw, before = folder, self.raw
        try:
            return self.run_on(day, web)
        finally:
            self.raw = before

    def test_headlines_never_change_the_plans(self):
        feed = (FIXTURES / 'news_alfa.xml').read_bytes()
        some = Path(self.temp.name) / 'some'
        none = Path(self.temp.name) / 'none'
        # Every stock has the same feed, except BETA, whose feed fails.
        code, log = self.run_into(some, DAY, self.web(news={s: feed for s in SYMBOLS if s != 'BETA'}))
        self.assertEqual(code, 0, log)
        code, log = self.run_into(none, DAY, self.web(down={'news'}))
        self.assertEqual(code, 0, log)

        with_news = json.loads((some / 'latest.json').read_text())
        without = json.loads((none / 'latest.json').read_text())
        rows = {r['symbol']: r for r in with_news['rows']}
        self.assertEqual(len(rows['ALFA']['news']), 5)
        self.assertEqual(rows['ALFA']['news'][0]['title'], 'Alfa Industries wins a turbine order')
        self.assertNotIn('news', rows['BETA'])
        self.assertFalse(any('news' in r for r in without['rows']))
        self.assertEqual([{k: v for k, v in r.items() if k != 'news'} for r in with_news['rows']], without['rows'])
        for name in ('record-2027-01.json', 'prices.json'):
            self.assertEqual((some / name).read_bytes(), (none / name).read_bytes(), name)
        if shutil.which('node'):
            done = subprocess.run(['node', 'scripts/check-data.ts', str(some)], cwd=ROOT, capture_output=True, text=True)
            self.assertEqual(done.returncode, 0, done.stderr)

    def test_an_empty_feed_gives_no_news(self):
        empty = (FIXTURES / 'news_empty.xml').read_bytes()
        self.run_on(DAY, self.web(news={'ALFA': empty}))
        self.assertNotIn('news', {r['symbol']: r for r in self.latest()['rows']}['ALFA'])

    def test_after_20_failed_headlines_in_a_row_the_scan_stops_asking(self):
        many = SYMBOLS + ('CHI', 'PSI', 'OMEGA', 'ALEPH', 'BETH')
        stocks, index = market('2025-09-01', DAY, many)
        web = FakeWeb(stocks, index, DAY)
        code, log = self.run_on(DAY, web)
        self.assertEqual(code, 0, log)
        self.assertEqual(len(self.latest()['rows']), 25)
        self.assertEqual(sum(1 for url in web.urls if url.startswith('https://feeds.finance.yahoo.com/')), 20)

    def test_the_log_names_no_stock(self):
        _, log = self.run_on(DAY, self.web(no_answer={'ALFA'}, nse_changes={'BETA': 1.01}))
        for symbol in SYMBOLS:
            self.assertNotRegex(log, rf'\b{symbol}\b')
        self.assertEqual(log.count('\n'), 1)


class _FlatWeb(FakeWeb):
    """Yahoo answers with one price and volume 0 on the day, and the NSE has no file."""

    def __init__(self, stocks, index, until):
        super().__init__(stocks, index, until, holiday=set())
        self.flat_day = until

    def get(self, url):
        if 'BhavCopy' in url and url.endswith(f'{self.flat_day.replace("-", "")}_F_0000.csv.zip'):
            self.urls.append(url)
            from swing.http import SourceError
            raise SourceError(404)
        return super().get(url)


if __name__ == '__main__':
    unittest.main()
