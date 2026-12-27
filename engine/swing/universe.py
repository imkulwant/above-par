"""The list of stocks: the Nifty 500, read every evening with one request,
and the NSE's daily price limits ("bands"). A broken download raises
UniverseError, so it never empties the list."""

import csv
import io
from collections.abc import Sequence
from typing import NamedTuple

from .calendar import Calendar
from .types import Bar

INDEX_URL = 'https://www.niftyindices.com/IndexConstituent/ind_nifty500list.csv'
BANDS_URL = 'https://nsearchives.nseindia.com/content/equities/sec_list.csv'
# A stock needs this many sessions with a price before it is ranked.
MIN_SESSIONS = 200
# A stock that left the index is still followed for this many sessions.
KEEP_SESSIONS = 65
INDEX_HEADER = ['Company Name', 'Industry', 'Symbol', 'Series', 'ISIN Code']
BANDS_HEADER = ['Symbol', 'Series', 'Security Name', 'Band', 'Remarks']


class Stock(NamedTuple):
    symbol: str
    name: str
    industry: str


class UniverseError(Exception):
    """The answer is not the expected list."""


def _rows(body: bytes, header: list[str]) -> list[dict[str, str]]:
    try:
        text = body.decode('utf-8-sig')
    except UnicodeDecodeError as error:
        raise UniverseError('the answer is not text') from error
    reader = csv.DictReader(io.StringIO(text))
    found = [name.strip() for name in reader.fieldnames or []]
    if found != header:
        raise UniverseError(f'unexpected columns: {found[:6]}')
    return [{key.strip(): (value or '').strip() for key, value in row.items() if key} for row in reader]


def parse_index(body: bytes, at_least: int = 400) -> list[Stock]:
    """The stocks of series EQ, sorted by symbol."""
    stocks = [
        Stock(row['Symbol'], row['Company Name'], row['Industry'])
        for row in _rows(body, INDEX_HEADER)
        if row['Series'] == 'EQ'
    ]
    if len(stocks) < at_least:
        raise UniverseError(f'only {len(stocks)} stocks, expected at least {at_least}')
    return sorted(stocks, key=lambda stock: stock.symbol)


def parse_bands(body: bytes) -> dict[str, float | None]:
    """The daily limit in percent for each stock of series EQ. None means no fixed limit."""
    return {
        row['Symbol']: None if row['Band'] == 'No Band' else float(row['Band'])
        for row in _rows(body, BANDS_HEADER)
        if row['Series'] == 'EQ'
    }


def old_enough(bars: Sequence[Bar | None]) -> bool:
    """At least 200 sessions with a price."""
    return sum(1 for bar in bars if bar is not None) >= MIN_SESSIONS


def still_kept(left_on: str, day: str, calendar: Calendar) -> bool:
    """At most 65 sessions after the stock left the index."""
    return day <= calendar.after(left_on, KEEP_SESSIONS)
