"""The small nightly job of Phase 1: prices of 25 large companies, checked
against the NSE's daily file, and whether each source answers GitHub's
servers. Phase 4 replaces it with the full scan.

Run as: PYTHONPATH=engine python3 -m swing.scan --raw .data-raw
Prints sources, counts and times only, never a symbol or a price."""

import argparse
import json
import sys
import time
from collections import Counter
from collections.abc import Callable, Sequence
from datetime import datetime, timedelta, timezone
from pathlib import Path

from . import http
from .http import SourceError
from .prices import PriceError, fetch_chart, last_trade_time, nse_url, parse_chart, parse_nse

INDIA = timezone(timedelta(hours=5, minutes=30))
# The day's bar is taken as final from 16:00 Indian time. Phase 1 measures when it really is.
FINAL_HOUR = 16
# Up to 30% of the stocks may be without a price.
MAX_MISSING_SHARE = 0.3
CHECK_LIMIT = 0.005

# A fixed list of large companies, which says nothing about chances.
PROBE = (
    'RELIANCE', 'TCS', 'HDFCBANK', 'ICICIBANK', 'INFY', 'SBIN', 'BHARTIARTL', 'ITC', 'LT',
    'HINDUNILVR', 'KOTAKBANK', 'AXISBANK', 'BAJFINANCE', 'MARUTI', 'ASIANPAINT', 'SUNPHARMA',
    'TITAN', 'ULTRACEMCO', 'NESTLEIND', 'WIPRO', 'NTPC', 'POWERGRID', 'ONGC', 'TATASTEEL', 'HCLTECH',
)

COMPANIES_URL = (
    'https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/TCS.NS'
    '?symbol=TCS.NS&type=annualNetIncome&period1=1262304000&period2={now}'
)
INDEX_URL = 'https://www.niftyindices.com/IndexConstituent/ind_nifty500list.csv'
RESULTS_URL = 'https://www.nseindia.com/api/event-calendar'


def signal_day(last_dates: Sequence[str]) -> str:
    """The most common date of the last bars; the later one on a tie."""
    counts = Counter(last_dates)
    return max(counts, key=lambda day: (counts[day], day))


def _india(moment: datetime) -> str:
    return moment.astimezone(INDIA).strftime('%Y-%m-%d %H:%M')


def _measure(name: str, fetch: Callable[[], bytes]) -> tuple[dict, bytes | None]:
    started = time.monotonic()
    try:
        body = fetch()
        status, ok = 200, True
    except SourceError as error:
        body, status, ok = None, error.status, False
    return {'name': name, 'ok': ok, 'status': status, 'seconds': round(time.monotonic() - started, 1)}, body


def run(raw: Path, now: datetime, get: Callable[[str], bytes]) -> int:
    local = now.astimezone(INDIA)
    today = local.date().isoformat()
    final = local.hour >= FINAL_HOUR

    started = time.monotonic()
    bars_of: dict[str, list] = {}
    last_trade = None
    status = 200
    for symbol in PROBE:
        try:
            body = fetch_chart(get, symbol)
            bars = parse_chart(body)
        except SourceError as error:
            status = error.status
            continue
        except (PriceError, ValueError, KeyError, IndexError, TypeError):
            continue
        # An unfinished bar of today is not a price yet.
        bars = [b for b in bars if b.date < today or (b.date == today and final)]
        if bars:
            bars_of[symbol] = bars
            stamp = last_trade_time(body)
            if stamp and (last_trade is None or stamp > last_trade):
                last_trade = stamp
    yahoo = {
        'name': 'yahoo_prices',
        'ok': bool(bars_of),
        'status': 200 if bars_of else status,
        'seconds': round(time.monotonic() - started, 1),
    }

    missing = len(PROBE) - len(bars_of)
    if missing > MAX_MISSING_SHARE * len(PROBE):
        print(f'too many stocks without a price: {missing} of {len(PROBE)}. Nothing was published.', file=sys.stderr)
        return 1

    signal = signal_day([bars[-1].date for bars in bars_of.values()])
    closes = {}
    for symbol in PROBE:
        bar = next((b for b in bars_of.get(symbol, []) if b.date == signal), None)
        if bar:
            closes[symbol] = bar.close

    target = raw / 'probe.json'
    if target.exists():
        old = json.loads(target.read_text())
        if old.get('signalDate') == signal:
            changed = sum(1 for row in old['rows'] if closes.get(row['symbol']) != row['close'])
            print(f'already published: {signal}')
            print(f'prices changed since then: {changed} of {len(old["rows"])}')
            return 0

    nse_source, nse_body = _measure('nse_prices', lambda: get(nse_url(signal)))
    nse = None
    if nse_body is not None:
        try:
            nse = parse_nse(nse_body)
        except (ValueError, KeyError, StopIteration, OSError):
            nse_source['ok'] = False
    sources = [
        yahoo,
        _measure('yahoo_fx', lambda: fetch_chart(get, 'SEKINR=X'))[0],
        _measure('yahoo_companies', lambda: get(COMPANIES_URL.format(now=int(now.timestamp()))))[0],
        nse_source,
        _measure('nse_index', lambda: get(INDEX_URL))[0],
        _measure('nse_results', lambda: get(RESULTS_URL))[0],
    ]

    rows = []
    for symbol, close in closes.items():
        check = nse.get(symbol) if nse else None
        rows.append({
            'symbol': symbol,
            'close': close,
            'nseClose': check.close if check and check.date == signal else None,
        })

    raw.mkdir(parents=True, exist_ok=True)
    temporary = raw / 'probe.json.tmp'
    temporary.write_text(json.dumps({'signalDate': signal, 'rows': rows, 'sources': sources}, indent=2) + '\n')
    temporary.replace(target)

    for source in sources:
        word = 'answered' if source['ok'] else 'no answer'
        print(f'{source["name"]}: {word}, status {source["status"]}, {source["seconds"]} s')
    if last_trade is not None:
        print(f'Yahoo last trade: {_india(datetime.fromtimestamp(last_trade, timezone.utc))} India time')
    print(f'Read at: {_india(now)} India time')
    print(f'published: {signal}, {len(rows)} of {len(PROBE)} stocks')
    checked = [r for r in rows if r['nseClose'] is not None]
    if nse is None:
        print('NSE check: not available')
    else:
        within = sum(1 for r in checked if abs(r['close'] - r['nseClose']) <= CHECK_LIMIT * r['nseClose'])
        print(f'NSE check: {within} of {len(checked)} within 0.5%')
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description='The small nightly job of Phase 1.')
    parser.add_argument('--raw', required=True, help='folder of the readable data files')
    args = parser.parse_args(argv)
    return run(Path(args.raw), datetime.now(timezone.utc), http.get)


if __name__ == '__main__':
    sys.exit(main())
