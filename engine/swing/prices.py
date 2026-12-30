"""All price access of the engine: Yahoo's chart for each stock, and the NSE's
daily file to check it. If Yahoo stops working, only this module changes.

The order of Yahoo's hosts, query2 first and query1 after a 429, a 5xx or no
answer, is copied from ../day-trader-skill/trader-scanner/scan.py
(`yahoo_get`), commit 3d0f4ef. See engine/THIRD_PARTY.md."""

import csv
import io
import json
import urllib.parse
import zipfile
from bisect import bisect_right
import math
from collections.abc import Callable, Mapping, Sequence
from datetime import date, datetime, timezone
from pathlib import Path
from typing import NamedTuple

from .calendar import Calendar
from .http import SourceError
from .types import Bar

YAHOO_HOSTS = ('https://query2.finance.yahoo.com', 'https://query1.finance.yahoo.com')
INDEX = '^NSEI'
RATE = 'SEKINR=X'
DECIMALS = 4
# An open this far from the previous close is a break. engine/data/breaks.json
# says for the known ones whether the price really moved ('real') or the
# history before it cannot be compared ('cut').
BREAK = 0.20
BREAKS = Path(__file__).parent.parent / 'data' / 'breaks.json'
BREAK_KINDS = ('real', 'cut')
# A session is thin when this share of the stocks that existed has no bar.
THIN_SHARE = 0.1
# Yahoo and the NSE agree when the closes are at most this far apart.
AGREE_LIMIT = 0.005
# The NSE renamed its daily file after this day.
LAST_OLD_NSE_FILE = '2024-07-05'
MONTHS = ('JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC')


class PriceError(Exception):
    """An answer that holds no prices: an error, an empty result or an HTML page."""


class Quotes(NamedTuple):
    bars: list[Bar]
    splits: list[tuple[str, float]]  # (date, new shares for one old share)
    dividends: list[tuple[str, float]]  # (date, amount per share)


def chart_url(symbol: str, range_: str = '2y') -> str:
    """Adds .NS for an NSE stock, but not for an index (^) or a rate (=X)."""
    name = symbol if symbol.startswith('^') or symbol.endswith('=X') else f'{symbol}.NS'
    return (
        f'{YAHOO_HOSTS[0]}/v8/finance/chart/{urllib.parse.quote(name, safe="^=")}'
        f'?range={range_}&interval=1d&events=div%7Csplit'
    )


def fetch_chart(get: Callable[[str], bytes], symbol: str, range_: str = '2y') -> bytes:
    url = chart_url(symbol, range_)
    try:
        return get(url)
    except SourceError as error:
        if error.status in (0, 429) or error.status >= 500:
            return get(url.replace(YAHOO_HOSTS[0], YAHOO_HOSTS[1], 1))
        raise


def _result(body: bytes) -> dict:
    try:
        chart = json.loads(body)['chart']
    except (ValueError, KeyError, TypeError) as error:
        raise PriceError('the answer is not a chart') from error
    if chart.get('error') or not chart.get('result'):
        raise PriceError('no chart in the answer')
    return chart['result'][0]


def _valid(o, h, l, c) -> bool:
    return None not in (o, h, l, c) and min(o, h, l, c) > 0 and h >= l


def parse_quotes(body: bytes) -> Quotes:
    """Yahoo's daily bars, splits and dividends, dated in the exchange's own
    time. Leaves out empty and impossible bars, and bars with volume 0 and four
    equal prices, which are no trading. Prices keep 4 decimals."""
    result = _result(body)
    offset = result['meta'].get('gmtoffset', 0)

    def day_of(stamp: int) -> str:
        return datetime.fromtimestamp(stamp + offset, timezone.utc).date().isoformat()

    try:
        quote = result['indicators']['quote'][0]
    except (KeyError, IndexError, TypeError) as error:
        raise PriceError('no prices in the chart') from error
    bars: dict[str, Bar] = {}
    for i, stamp in enumerate(result.get('timestamp') or []):
        o, h, l, c = (quote[k][i] for k in ('open', 'high', 'low', 'close'))
        if not _valid(o, h, l, c):
            continue
        o, h, l, c = (round(x, DECIMALS) for x in (o, h, l, c))
        volume = int(quote['volume'][i] or 0)
        if volume == 0 and o == h == l == c:
            continue
        day = day_of(stamp)
        bars[day] = Bar(day, o, h, l, c, volume)
    events = result.get('events') or {}
    splits = sorted(
        (day_of(s['date']), s['numerator'] / s['denominator'])
        for s in (events.get('splits') or {}).values()
        if s.get('numerator') and s.get('denominator')
    )
    dividends = sorted((day_of(d['date']), d['amount']) for d in (events.get('dividends') or {}).values())
    return Quotes([bars[day] for day in sorted(bars)], splits, dividends)


def parse_chart(body: bytes) -> list[Bar]:
    return parse_quotes(body).bars


def last_trade_time(body: bytes) -> int | None:
    """When Yahoo saw the last trade, in seconds since 1970."""
    return _result(body)['meta'].get('regularMarketTime')


def closes_on(bars: Sequence[Bar], sessions: Sequence[str]) -> list[float]:
    """For an index or a rate: the last known close on each session. A session
    before the first bar takes the first close."""
    dates = [bar.date for bar in bars]
    return [bars[max(bisect_right(dates, session) - 1, 0)].close for session in sessions]


def nse_url(day: str) -> str:
    """The NSE's daily file. It has another name up to 5 Jul 2024."""
    if day <= LAST_OLD_NSE_FILE:
        d = date.fromisoformat(day)
        month = MONTHS[d.month - 1]
        return (
            'https://nsearchives.nseindia.com/content/historical/EQUITIES/'
            f'{d.year}/{month}/cm{d.day:02d}{month}{d.year}bhav.csv.zip'
        )
    return (
        'https://nsearchives.nseindia.com/content/cm/'
        f'BhavCopy_NSE_CM_0_0_0_{day.replace("-", "")}_F_0000.csv.zip'
    )


def _old_date(text: str) -> str:
    """03-NOV-2023 to 2023-11-03, with a fixed month table."""
    day, month, year = text.strip().split('-')
    return f'{year}-{MONTHS.index(month.upper()) + 1:02d}-{int(day):02d}'


def parse_nse(body: bytes) -> dict[str, Bar]:
    """The NSE's daily file, in either format: one bar per stock of series EQ."""
    with zipfile.ZipFile(io.BytesIO(body)) as archive:
        name = next(n for n in archive.namelist() if n.lower().endswith('.csv'))
        text = archive.read(name).decode('utf-8-sig')
    reader = csv.DictReader(io.StringIO(text))
    old = 'TckrSymb' not in (reader.fieldnames or [])
    bars = {}
    for row in reader:
        if old:
            if row['SERIES'].strip() != 'EQ':
                continue
            symbol, day = row['SYMBOL'].strip(), _old_date(row['TIMESTAMP'])
            prices = (row['OPEN'], row['HIGH'], row['LOW'], row['CLOSE'])
            volume = row['TOTTRDQTY']
        else:
            if row['SctySrs'].strip() != 'EQ' or row.get('Sgmt', 'CM').strip() != 'CM':
                continue
            symbol, day = row['TckrSymb'].strip(), row['TradDt'].strip()
            prices = (row['OpnPric'], row['HghPric'], row['LwPric'], row['ClsPric'])
            volume = row['TtlTradgVol']
        o, h, l, c = (round(float(p), DECIMALS) for p in prices)
        bars[symbol] = Bar(day, o, h, l, c, int(float(volume or 0)))
    return bars


def real_bars(bars: Sequence[Bar], calendar: Calendar) -> list[Bar]:
    """Only for stocks: drops volume 0 and every day that is not a session.
    A bar with one price and volume is kept, because it is locked, not missing.
    The index has real days with volume 0, so it does not use this."""
    return [bar for bar in bars if bar.volume > 0 and calendar.is_session(bar.date)]


def thin_sessions(by_symbol: Mapping[str, Sequence[Bar]], sessions: Sequence[str]) -> list[str]:
    """Sessions where 10% or more of the stocks that already existed have no bar.
    A stock counts from its first bar."""
    firsts = {symbol: bars[0].date for symbol, bars in by_symbol.items() if bars}
    dates = {symbol: {bar.date for bar in bars} for symbol, bars in by_symbol.items()}
    thin = []
    for session in sessions:
        existing = [symbol for symbol, first in firsts.items() if first <= session]
        lacking = sum(1 for symbol in existing if session not in dates[symbol])
        if existing and lacking >= THIN_SHARE * len(existing) - 1e-9:
            thin.append(session)
    return thin


def fill_from_nse(bars: Sequence[Bar], day: str, nse: Bar | None, splits: Sequence[tuple[str, float]]) -> list[Bar]:
    """Adds the NSE's bar for a day Yahoo lacks. Yahoo's prices are adjusted for
    later splits, so the NSE's are too: prices divided by, and volume multiplied
    by, the splits after that day."""
    if nse is None or any(bar.date == day for bar in bars):
        return list(bars)
    ratio = math.prod(r for date_, r in splits if date_ > day)
    o, h, l, c = (round(x / ratio, DECIMALS) for x in (nse.open, nse.high, nse.low, nse.close))
    added = Bar(day, o, h, l, c, math.floor(nse.volume * ratio))
    return sorted([*bars, added], key=lambda bar: bar.date)


def fill_if_on_scale(bars: Sequence[Bar], day: str, nse: Bar | None, splits: Sequence[tuple[str, float]]) -> list[Bar]:
    """fill_from_nse, unless the added bar, or the one after it, would open more
    than 20% from the close before. Yahoo also adjusts for bonus issues, rights
    issues and demergers that it does not list as splits, so the NSE's price is
    then on another scale, and the day stays empty (docs/DECISIONS.md, row 15)."""
    filled = fill_from_nse(bars, day, nse, splits)
    if len(filled) == len(bars):
        return filled
    i = next(k for k, bar in enumerate(filled) if bar.date == day)
    return list(bars) if open_gaps(filled[max(i - 1, 0) : i + 2]) else filled


def agrees(yahoo: Bar, nse: Bar) -> bool:
    """The closes are at most 0.5% apart, measured from the NSE's close."""
    return abs(yahoo.close - nse.close) <= AGREE_LIMIT * nse.close + 1e-9


def on_sessions(bars: Sequence[Bar], sessions: Sequence[str]) -> list[Bar | None]:
    """One entry per session, None where there is no bar: what follow needs."""
    by_date = {bar.date: bar for bar in bars}
    return [by_date.get(session) for session in sessions]


def load_breaks(path: Path = BREAKS) -> dict[str, list[tuple[str, str]]]:
    """symbol -> [(date, 'real' | 'cut')], sorted by date."""
    breaks: dict[str, list[tuple[str, str]]] = {}
    seen = set()
    for row in json.loads(path.read_text()):
        if row['kind'] not in BREAK_KINDS:
            raise ValueError(f'unknown kind of break: {row["kind"]}')
        key = (row['symbol'], row['date'])
        if key in seen:
            raise ValueError(f'a break is listed twice: {row["symbol"]} {row["date"]}')
        seen.add(key)
        breaks.setdefault(row['symbol'], []).append((row['date'], row['kind']))
    return {symbol: sorted(rows) for symbol, rows in breaks.items()}


def open_gaps(bars: Sequence[Bar]) -> list[str]:
    """Days that open more than 20% from the previous close. Exactly 20%, the
    daily limit, is not a break."""
    return [
        bar.date
        for before, bar in zip(bars, bars[1:])
        if abs(bar.open / before.close - 1) > BREAK + 1e-9
    ]


def price_breaks(
    symbol: str, bars: Sequence[Bar], breaks: Mapping[str, Sequence[tuple[str, str]]]
) -> list[tuple[str, str | None]]:
    """open_gaps with their kind. None means not classified yet."""
    kinds = dict(breaks.get(symbol, ()))
    return [(day, kinds.get(day)) for day in open_gaps(bars)]


def after_cut(symbol: str, bars: Sequence[Bar], breaks: Mapping[str, Sequence[tuple[str, str]]]) -> list[Bar]:
    """The bars from the day of the last cut on. Prices before a cut cannot be
    compared with those after it."""
    cuts = [day for day, kind in breaks.get(symbol, ()) if kind == 'cut']
    if not cuts:
        return list(bars)
    last = max(cuts)
    return [bar for bar in bars if bar.date >= last]
