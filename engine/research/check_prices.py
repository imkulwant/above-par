"""Checks the engine with real prices. Run by hand: npm run check:prices.

Needs the network the first time. The 10-year charts of TCS, TRENT, VEDL and
TMPV and the NSE file of 1 Feb 2026 are saved in .research/check/ (never
committed) and read from there afterwards.

It prints one line per check and exits with 1 if any fails. It prints no
price except the two expected ones, which are already in docs/plans/phase-2.md."""

import importlib.util
import json
import sys
from collections.abc import Callable
from pathlib import Path

from swing import http
from swing.calendar import Calendar
from swing.http import SourceError
from swing.prices import (
    PriceError,
    after_cut,
    agrees,
    fetch_chart,
    fill_from_nse,
    load_breaks,
    nse_url,
    parse_nse,
    parse_quotes,
    price_breaks,
    real_bars,
)
from swing.setups import SETUPS, WINDOW, new_setups
from swing.universe import MIN_SESSIONS

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / '.research' / 'check'
SKILL = ROOT.parent / 'day-trader-skill' / 'trader-scanner' / 'scan.py'
SYMBOLS = ('TCS', 'TRENT', 'VEDL', 'TMPV')
CUT_SYMBOLS = ('VEDL', 'TMPV', 'TRENT')
HOLIDAY = '2026-01-15'
EXTRA = '2026-02-01'
# From docs/plans/phase-2.md: TCS as in the NSE file, TRENT is 3,729.00 / 1.5 (split of 4 Jun 2026).
EXPECTED_FILL = {'TCS': 3186.90, 'TRENT': 2486.00}


def cached(name: str, fetch: Callable[[], bytes]) -> bytes:
    path = CACHE / name
    if path.exists():
        return path.read_bytes()
    body = fetch()
    CACHE.mkdir(parents=True, exist_ok=True)
    path.write_bytes(body)
    return body


def yahoo_dates(body: bytes) -> set[str]:
    """Every day in Yahoo's answer, before any cleaning."""
    from datetime import datetime, timezone

    result = json.loads(body)['chart']['result'][0]
    offset = result['meta'].get('gmtoffset', 0)
    return {
        datetime.fromtimestamp(stamp + offset, timezone.utc).date().isoformat()
        for stamp in result.get('timestamp') or []
    }


def load_skill():
    """The skill's own find_setups, imported without writing anything there."""
    sys.dont_write_bytecode = True
    spec = importlib.util.spec_from_file_location('skill_scan', SKILL)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def skill_new_setups(find_setups, closes: list[float]) -> list[str]:
    """The same windows as new_setups, with the skill's function."""
    if len(closes) < WINDOW + 1:
        return []
    now = find_setups(closes[-WINDOW:])[0]
    before = find_setups(closes[-WINDOW - 1 : -1])[0]
    return [setup for setup in SETUPS if setup in now and setup not in before]


def main() -> int:
    try:
        raw = {s: cached(f'{s}.json', lambda s=s: fetch_chart(http.get, s, '10y')) for s in SYMBOLS}
        nse = parse_nse(cached(f'nse-{EXTRA}.zip', lambda: http.get(nse_url(EXTRA))))
        quotes = {s: parse_quotes(body) for s, body in raw.items()}
    except (SourceError, PriceError, OSError, ValueError) as error:
        print(f'FAIL  could not read the prices: {type(error).__name__} {error}')
        return 1

    calendar = Calendar.load()
    breaks = load_breaks()
    results: list[bool] = []

    def check(ok: bool, text: str) -> None:
        print(f'{"PASS" if ok else "FAIL"}  {text}')
        results.append(ok)

    cleaned = {s: real_bars(q.bars, calendar) for s, q in quotes.items()}
    repaired = {s: fill_from_nse(cleaned[s], EXTRA, nse.get(s), quotes[s].splits) for s in SYMBOLS}

    # 1. A holiday that Yahoo still shows is dropped.
    tcs_days = {bar.date for bar in cleaned['TCS']}
    check(
        HOLIDAY in yahoo_dates(raw['TCS']) and HOLIDAY not in tcs_days,
        "15 Jan 2026 is in Yahoo's answer for TCS and not in the cleaned bars",
    )

    # 2. The Sunday session that Yahoo lacks is filled from the NSE file.
    filled_ok = True
    for symbol, expected in EXPECTED_FILL.items():
        bar = next((b for b in repaired[symbol] if b.date == EXTRA), None)
        missing = EXTRA not in yahoo_dates(raw[symbol])
        filled_ok = filled_ok and missing and bar is not None and abs(bar.close - expected) < 0.005
    check(
        filled_ok,
        '1 Feb 2026 is missing at Yahoo and filled from the NSE file: TCS 3186.90, TRENT 2486.00'
        if filled_ok
        else '1 Feb 2026 is missing at Yahoo and filled from the NSE file: differs from the expected closes',
    )

    # 3. Nothing before a cut is used.
    cuts = {s: max(d for d, kind in breaks[s] if kind == 'cut') for s in CUT_SYMBOLS}
    kept = {s: after_cut(s, repaired[s], breaks) for s in CUT_SYMBOLS}
    check(
        all(kept[s] and kept[s][0].date >= cuts[s] for s in CUT_SYMBOLS),
        'no bar of VEDL before 2026-04-30, TMPV before 2025-10-14, TRENT before 2026-01-01',
    )

    # 4. The first signal needs 200 sessions after the cut, so no trade crosses it.
    def first_signal_after_cut(symbol: str) -> bool:
        bars = kept[symbol]
        if len(bars) < MIN_SESSIONS:
            return True  # no signal yet at all
        return bars[MIN_SESSIONS - 1].date >= cuts[symbol]

    check(
        all(first_signal_after_cut(s) for s in CUT_SYMBOLS),
        'no test trade crosses a break: the first signal is on or after the cut, for all three',
    )

    # 5. The setups are the skill's own.
    find_setups = load_skill().find_setups
    closes = [bar.close for bar in repaired['TCS']]
    same = all(
        new_setups(closes[: i + 1]) == skill_new_setups(find_setups, closes[: i + 1])
        for i in range(WINDOW, len(closes))
    )
    check(same, 'TCS: new_setups equals ../day-trader-skill on every day')

    # 6. Yahoo and the NSE agree, and no gap is unexplained.
    feb1 = next((b for b in repaired['TCS'] if b.date == EXTRA), None)
    unexplained = [day for day, kind in price_breaks('TCS', repaired['TCS'], breaks) if kind is None]
    check(
        feb1 is not None and 'TCS' in nse and agrees(feb1, nse['TCS']) and not unexplained,
        'TCS: Yahoo and the NSE agree on 1 Feb 2026 after filling, and every gap over 20% is in breaks.json',
    )
    return 0 if all(results) else 1


if __name__ == '__main__':
    sys.exit(main())
