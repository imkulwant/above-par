"""A fake web for the scan tests: invented stocks, the index, the NSE's daily
files, the price limits, the exchange rate and the results calendar. It
answers by address, like swing.http.get. Never real prices."""

import io
import json
import math
import random
import urllib.parse
import zipfile
from calendar import timegm
from datetime import date

from swing.calendar import Calendar
from swing.events import EVENTS_URL
from swing.http import SourceError
from swing.prices import INDEX, RATE, YAHOO_HOSTS, nse_url
from swing.types import Bar
from swing.universe import BANDS_URL, INDEX_URL

SYMBOLS = ('ALFA', 'BETA', 'GAMA', 'DELTA', 'EPSI', 'ZETA', 'ETA', 'THETA', 'IOTA', 'KAPPA',
           'LAMDA', 'MU', 'NU', 'XI', 'OMI', 'PI', 'RHO', 'SIGMA', 'TAU', 'UPSI')
CALENDAR = Calendar.load()


def walk(seed: int, days: list[str], start: float = 500.0) -> list[Bar]:
    rng = random.Random(seed)
    bars, close = [], start
    for day in days:
        o = round(close * (1 + rng.uniform(-0.01, 0.01)), 2)
        c = round(o * (1 + rng.uniform(-0.025, 0.026)), 2)
        h = round(max(o, c) * (1 + rng.uniform(0, 0.012)), 2)
        l = round(min(o, c) * (1 - rng.uniform(0, 0.012)), 2)
        bars.append(Bar(day, o, h, l, c, rng.randint(10_000, 90_000)))
        close = c
    return bars


def market(first: str, last: str, symbols=SYMBOLS, seed: int = 7) -> tuple[dict[str, list[Bar]], list[Bar]]:
    """Bars for every session from first to last: stocks and the index."""
    days = CALENDAR.between(first, last)
    stocks = {s: walk(seed * 1000 + i, days, 200 + 40 * i) for i, s in enumerate(symbols)}
    return stocks, walk(seed, days, 20000.0)


def _stamp(day: str) -> int:
    return timegm(date.fromisoformat(day).timetuple()) + 4 * 3600


def chart(bars: list[Bar], splits=()) -> bytes:
    events = {'splits': {str(_stamp(d)): {'date': _stamp(d), 'numerator': r, 'denominator': 1} for d, r in splits}}
    return json.dumps({'chart': {'result': [{
        'meta': {'gmtoffset': 19800, 'regularMarketTime': _stamp(bars[-1].date) if bars else 0},
        'timestamp': [_stamp(b.date) for b in bars],
        'events': events,
        'indicators': {'quote': [{
            'open': [b.open for b in bars], 'high': [b.high for b in bars], 'low': [b.low for b in bars],
            'close': [b.close for b in bars], 'volume': [b.volume for b in bars]}]}}], 'error': None}}).encode()


def nse_zip(day: str, bars: dict[str, Bar]) -> bytes:
    header = 'TradDt,Sgmt,TckrSymb,SctySrs,OpnPric,HghPric,LwPric,ClsPric,TtlTradgVol\n'
    rows = ''.join(f'{day},CM,{s},EQ,{b.open},{b.high},{b.low},{b.close},{b.volume}\n' for s, b in bars.items())
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w') as archive:
        archive.writestr('bhav.csv', header + rows)
    return buffer.getvalue()


class FakeWeb:
    """stocks: symbol -> all bars, also later ones. until: the last day anyone knows.

    Switches: down (names of sources that do not answer: 'list', 'nse', 'bands', 'fx', 'events', 'index',
    'news'), news (symbol -> the headline feed; any other symbol has none and gets a 404),
    no_answer (symbols Yahoo does not answer for), yahoo_missing (days Yahoo lacks for every stock and the
    index), holiday (days nobody has: no NSE file either), nse_changes (symbol -> factor for the NSE's close),
    nse_scale (symbol -> (day, factor) for the NSE's whole bar of that day, as on another scale than Yahoo),
    members (the stock list, by default all), splits (symbol -> [(date, ratio)])."""

    def __init__(self, stocks, index, until, *, down=(), no_answer=(), yahoo_missing=(), holiday=(),
                 nse_changes=None, nse_scale=None, members=None, splits=None, events=None, news=None):
        self.stocks, self.index, self.until = stocks, index, until
        self.down, self.no_answer = set(down), set(no_answer)
        self.yahoo_missing, self.holiday = set(yahoo_missing), set(holiday)
        self.nse_changes = nse_changes or {}
        self.nse_scale = nse_scale or {}
        self.members = list(members) if members is not None else list(stocks)
        self.splits = splits or {}
        self.events = events
        self.news = news or {}
        self.urls: list[str] = []

    def _known(self, bars, yahoo=True):
        hidden = self.holiday | (self.yahoo_missing if yahoo else set())
        return [b for b in bars if b.date <= self.until and b.date not in hidden]

    def get(self, url: str) -> bytes:
        self.urls.append(url)
        if url == INDEX_URL:
            if 'list' in self.down:
                raise SourceError(503)
            rows = ''.join(f'{s.title()} Ltd,Power,{s},EQ,INE{i:09d}\n' for i, s in enumerate(self.members))
            return ('Company Name,Industry,Symbol,Series,ISIN Code\n' + rows).encode()
        if url == BANDS_URL:
            if 'bands' in self.down:
                raise SourceError(503)
            rows = ''.join(f'{s},EQ,{s.title()} Ltd,{"No Band" if i % 5 == 0 else "20"},\n'
                           for i, s in enumerate(self.stocks))
            return ('Symbol,Series,Security Name,Band,Remarks\n' + rows).encode()
        if url == EVENTS_URL:
            if 'events' in self.down:
                raise SourceError(403)
            items = self.events if self.events is not None else [
                {'symbol': 'ALFA', 'company': 'Alfa Ltd', 'purpose': 'Financial Results', 'bm_desc': '',
                 'date': '28-Jan-2027'}]
            return json.dumps(items).encode()
        if url.startswith('https://feeds.finance.yahoo.com/'):
            if 'news' in self.down:
                raise SourceError(503)
            name = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query)['s'][0].removesuffix('.NS')
            if name not in self.news:
                raise SourceError(404)
            return self.news[name]
        if '/v8/finance/chart/' in url:
            name = url.split('/chart/')[1].split('?')[0]
            name = name.replace('%5E', '^').replace('.NS', '')
            if name == INDEX:
                if 'index' in self.down:
                    raise SourceError(503)
                return chart(self._known(self.index))
            if name == RATE:
                if 'fx' in self.down:
                    raise SourceError(503)
                return chart([Bar(b.date, 9.1, 9.2, 9.0, 9.1234, 0) for b in self._known(self.index)[-5:]])
            if name in self.no_answer or name not in self.stocks:
                raise SourceError(404)
            bars = self._known(self.stocks[name])
            splits = [(d, r) for d, r in self.splits.get(name, ()) if d <= self.until]
            for d, r in splits:   # Yahoo shows earlier days in new shares
                bars = [b._replace(open=round(b.open / r, 4), high=round(b.high / r, 4), low=round(b.low / r, 4),
                                   close=round(b.close / r, 4), volume=math.floor(b.volume * r))
                        if b.date < d else b for b in bars]
            return chart(bars, splits)
        if 'nsearchives' in url and 'BhavCopy' in url:
            if 'nse' in self.down:
                raise SourceError(503)
            day = next((d for d in CALENDAR.between('2024-07-08', self.until) if nse_url(d) == url), None)
            if day is None or day in self.holiday:
                raise SourceError(404)
            found = {}
            for s, bars in self.stocks.items():
                bar = next((b for b in bars if b.date == day), None)
                if bar:
                    factor = self.nse_changes.get(s, 1.0)
                    found[s] = bar._replace(close=round(bar.close * factor, 2))
                    scale_day, scale = self.nse_scale.get(s, (None, 1.0))
                    if scale_day == day:
                        found[s] = bar._replace(open=round(bar.open * scale, 2), high=round(bar.high * scale, 2),
                                                low=round(bar.low * scale, 2), close=round(bar.close * scale, 2))
            return nse_zip(day, found)
        raise SourceError(404)
