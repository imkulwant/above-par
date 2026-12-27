"""Ten years of prices for the research, in a local cache that can resume:
npm run research:download. Standard library only.

Saves into .research/ (never committed): index.csv (the Nifty 500 list),
charts/<SYMBOL>.json (Yahoo's answer for each stock and for the index),
nse/<date>.zip (the NSE's file for each session that 10% or more of the stocks
lack) and manifest.json. A file that exists is never asked for again, so a
stopped run goes on where it stopped, and a complete cache makes no request.

Prints only counts, dates and symbols, never a price."""

import argparse
import hashlib
import json
import os
import sys
from collections.abc import Callable, Sequence
from datetime import datetime
from pathlib import Path

from swing import http
from swing.calendar import INDIA, Calendar
from swing.http import SourceError
from swing.prices import (
    INDEX,
    PriceError,
    Quotes,
    after_cut,
    closes_on,
    fetch_chart,
    fill_from_nse,
    open_gaps,
    load_breaks,
    nse_url,
    parse_nse,
    parse_quotes,
    price_breaks,
    real_bars,
    thin_sessions,
)
from swing.types import Bar
from swing.universe import INDEX_URL, parse_index

ROOT = Path(__file__).resolve().parents[2]
FOLDER = ROOT / '.research'
RANGE = '10y'
# holidays.json starts here, so earlier days cannot be checked.
FIRST_DAY = '2017-01-01'
# A run with more failed stocks than this share exits with 1.
MOST_FAILED = 0.02


class DownloadError(Exception):
    """The cache cannot be used until a person looks at it."""


def _save(path: Path, body: bytes) -> None:
    """Writes under a temporary name first, so a stopped run never leaves half a file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + '.tmp')
    temporary.write_bytes(body)
    os.replace(temporary, path)


def _cached(path: Path, fetch: Callable[[], bytes]) -> bytes:
    if path.exists():
        return path.read_bytes()
    body = fetch()
    _save(path, body)
    return body


def _chart_path(folder: Path, symbol: str) -> Path:
    return folder / 'charts' / f'{symbol}.json'


def _nse_path(folder: Path, day: str) -> Path:
    return folder / 'nse' / f'{day}.zip'


def _sessions(calendar: Calendar, by_symbol: dict[str, list[Bar]], today: str) -> list[str]:
    firsts = [bars[0].date for bars in by_symbol.values() if bars]
    if not firsts:
        raise DownloadError('no stock has a price')
    return calendar.between(max(FIRST_DAY, min(firsts)), today)


def _stock_bars(quotes: Quotes, calendar: Calendar, last: str) -> list[Bar]:
    return [bar for bar in real_bars(quotes.bars, calendar) if bar.date <= last]


def _breaks_at(bars: list[Bar], i: int) -> bool:
    """Whether the bar at i, or the one after it, opens more than 20% from the close before."""
    return bool(open_gaps(bars[max(i - 1, 0) : i + 2]))


def _repaired(
    symbol: str, quotes: Quotes, calendar: Calendar, sessions: list[str],
    nse: dict[str, dict[str, Bar]], breaks: dict,
) -> tuple[list[Bar], list[str]]:
    """real_bars, fill_from_nse and after_cut, in that order. A filled bar that
    would open a break is left out: Yahoo also adjusts for bonus issues, rights
    issues and demergers that it does not list as splits, so the NSE's price is
    then on another scale. Returns the bars and the days left out."""
    bars = [bar for bar in real_bars(quotes.bars, calendar) if sessions[0] <= bar.date <= sessions[-1]]
    skipped = []
    for day, by_symbol in nse.items():
        if not bars or bars[0].date > day:
            continue
        filled = fill_from_nse(bars, day, by_symbol.get(symbol), quotes.splits)
        if len(filled) == len(bars):
            continue
        i = next(k for k, bar in enumerate(filled) if bar.date == day)
        if _breaks_at(filled, i):
            skipped.append(day)
        else:
            bars = filled
    return after_cut(symbol, bars, breaks), skipped


def download(folder: Path, today: str, get: Callable[[str], bytes], *, at_least: int = 400) -> dict:
    """Fetches what the cache lacks and returns the manifest. today is the last
    session whose bar is final. at_least: the fewest stocks in the list."""
    calendar = Calendar.load()
    stocks = parse_index(_cached(folder / 'index.csv', lambda: get(INDEX_URL)), at_least)
    index_body = _cached(_chart_path(folder, INDEX), lambda: fetch_chart(get, INDEX, RANGE))
    parse_quotes(index_body)

    quotes: dict[str, Quotes] = {}
    failed = []
    for stock in stocks:
        path = _chart_path(folder, stock.symbol)
        if path.exists():
            quotes[stock.symbol] = parse_quotes(path.read_bytes())
            continue
        try:
            body = fetch_chart(get, stock.symbol, RANGE)
            quotes[stock.symbol] = parse_quotes(body)
        except (SourceError, PriceError):
            failed.append(stock.symbol)
            continue
        _save(path, body)

    by_symbol = {symbol: _stock_bars(q, calendar, today) for symbol, q in quotes.items()}
    sessions = _sessions(calendar, by_symbol, today)
    thin = thin_sessions({s: [b for b in bars if b.date >= sessions[0]] for s, bars in by_symbol.items()}, sessions)
    nse = {}
    for day in thin:
        def fetch(day=day):
            try:
                return get(nse_url(day))
            except SourceError as error:
                if error.status == 404:
                    raise DownloadError(f'{day} is not a session. Correct engine/data/holidays.json.') from error
                raise
        nse[day] = parse_nse(_cached(_nse_path(folder, day), fetch))

    breaks = load_breaks()
    skipped_fills = []
    for symbol in sorted(quotes):
        bars, skipped = _repaired(symbol, quotes[symbol], calendar, sessions, nse, breaks)
        skipped_fills += [[symbol, day] for day in skipped]
        unknown = [day for day, kind in price_breaks(symbol, bars, breaks) if kind is None]
        if unknown:
            raise DownloadError(
                f'{symbol} opens more than 20% from the close before on {", ".join(unknown)}. '
                'Classify it in engine/data/breaks.json, as in Task 2.6.'
            )

    used = [folder / 'index.csv', _chart_path(folder, INDEX), *(_chart_path(folder, symbol) for symbol in quotes),
            *(_nse_path(folder, day) for day in thin)]
    hashes = {path.relative_to(folder).as_posix(): hashlib.sha256(path.read_bytes()).hexdigest() for path in sorted(used)}
    manifest = {
        'asOf': today,
        'firstSession': sessions[0],
        'lastSession': sessions[-1],
        'stocks': sorted(quotes),
        'failed': failed,
        'filledSessions': thin,
        'skippedFills': skipped_fills,
        'sha256': hashes,
        'fingerprint': hashlib.sha256(''.join(sorted(hashes.values())).encode()).hexdigest(),
    }
    _save(folder / 'manifest.json', (json.dumps(manifest, indent=2) + '\n').encode())
    return manifest


def load_sessions(folder: Path) -> list[str]:
    """The sessions of the cache, from its manifest alone."""
    manifest = json.loads((folder / 'manifest.json').read_text())
    return Calendar.load().between(manifest['firstSession'], manifest['lastSession'])


def load(folder: Path) -> tuple[dict[str, Quotes], list[float], list[str]]:
    """The repaired bars of every stock, the index's close on each session, and
    the sessions. Applies real_bars, fill_from_nse and after_cut, in that order."""
    manifest = json.loads((folder / 'manifest.json').read_text())
    calendar = Calendar.load()
    sessions = load_sessions(folder)
    nse = {day: parse_nse(_nse_path(folder, day).read_bytes()) for day in manifest['filledSessions']}
    breaks = load_breaks()
    out = {}
    for symbol in manifest['stocks']:
        quotes = parse_quotes(_chart_path(folder, symbol).read_bytes())
        bars, _ = _repaired(symbol, quotes, calendar, sessions, nse, breaks)
        out[symbol] = Quotes(bars, quotes.splits, quotes.dividends)
    index = parse_quotes(_chart_path(folder, INDEX).read_bytes()).bars
    return out, closes_on(index, sessions), sessions


def main(argv: Sequence[str] | None = None, get: Callable[[str], bytes] = http.get) -> int:
    parser = argparse.ArgumentParser(description='Downloads ten years of prices into .research/.')
    parser.add_argument('--folder', default=str(FOLDER))
    parser.add_argument('--today', help='the last session whose bar is final, by default from the clock')
    parser.add_argument('--at-least', type=int, default=400)
    args = parser.parse_args(argv)
    today = args.today or Calendar.load().last_ended(datetime.now(INDIA))
    try:
        manifest = download(Path(args.folder), today, get, at_least=args.at_least)
    except DownloadError as error:
        print(error)
        return 1
    total = len(manifest['stocks']) + len(manifest['failed'])
    print(f'{len(manifest["stocks"])} stocks, {manifest["firstSession"]} to {manifest["lastSession"]}')
    print(f'filled from the NSE: {", ".join(manifest["filledSessions"]) or "none"}')
    print(f'fills left out, on another scale than Yahoo: {len(manifest["skippedFills"])}')
    print(f'fingerprint {manifest["fingerprint"]}')
    if len(manifest['failed']) > MOST_FAILED * total:
        print(f'{len(manifest["failed"])} of {total} stocks failed: {", ".join(manifest["failed"])}')
        return 1
    if manifest['failed']:
        print(f'failed, asked for again next time: {", ".join(manifest["failed"])}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
