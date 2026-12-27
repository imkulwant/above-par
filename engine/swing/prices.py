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
from collections.abc import Callable
from datetime import datetime, timezone

from .http import SourceError
from .types import Bar

YAHOO_HOSTS = ('https://query2.finance.yahoo.com', 'https://query1.finance.yahoo.com')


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
    chart = json.loads(body)['chart']
    if chart.get('error') or not chart.get('result'):
        raise ValueError('no chart in the answer')
    return chart['result'][0]


def parse_chart(body: bytes) -> list[Bar]:
    """Yahoo's daily bars, dated in the exchange's own time. Leaves out empty
    bars, and bars with volume 0 and four equal prices, which are no trading."""
    result = _result(body)
    offset = result['meta'].get('gmtoffset', 0)
    quote = result['indicators']['quote'][0]
    bars: dict[str, Bar] = {}
    for i, stamp in enumerate(result.get('timestamp') or []):
        o, h, l, c = (quote[k][i] for k in ('open', 'high', 'low', 'close'))
        if None in (o, h, l, c):
            continue
        # Yahoo's floats carry noise such as 1215.8000001, so compare rounded prices.
        o, h, l, c = (round(x, 2) for x in (o, h, l, c))
        volume = int(quote['volume'][i] or 0)
        if volume == 0 and o == h == l == c:
            continue
        day = datetime.fromtimestamp(stamp + offset, timezone.utc).date().isoformat()
        bars[day] = Bar(day, o, h, l, c, volume)
    return [bars[day] for day in sorted(bars)]


def last_trade_time(body: bytes) -> int | None:
    """When Yahoo saw the last trade, in seconds since 1970."""
    return _result(body)['meta'].get('regularMarketTime')


def nse_url(day: str) -> str:
    return (
        'https://nsearchives.nseindia.com/content/cm/'
        f'BhavCopy_NSE_CM_0_0_0_{day.replace("-", "")}_F_0000.csv.zip'
    )


def parse_nse(body: bytes) -> dict[str, Bar]:
    """The NSE's daily file: one bar per stock of series EQ."""
    with zipfile.ZipFile(io.BytesIO(body)) as archive:
        name = next(n for n in archive.namelist() if n.lower().endswith('.csv'))
        text = archive.read(name).decode('utf-8-sig')
    bars = {}
    for row in csv.DictReader(io.StringIO(text)):
        if row.get('SctySrs', '').strip() != 'EQ' or row.get('Sgmt', 'CM').strip() != 'CM':
            continue
        symbol = row['TckrSymb'].strip()
        bars[symbol] = Bar(
            row['TradDt'].strip(),
            float(row['OpnPric']),
            float(row['HghPric']),
            float(row['LwPric']),
            float(row['ClsPric']),
            int(float(row['TtlTradgVol'] or 0)),
        )
    return bars
