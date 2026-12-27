"""Writes the readable data files of the contract into .data-raw/: latest,
prices and the record months. src/domain/contract.ts checks them."""

import json
import os
from collections.abc import Mapping, Sequence
from pathlib import Path

HOLDS = ('5', '10', '20', '40', '60')
PAST = 250
AHEAD = 65
PRICE_DIGITS = 2
SHARE_DIGITS = 4
ROW_KEYS = ('symbol', 'name', 'kind', 'exchange', 'currency', 'industry', 'oldSignalDate', 'close', 'atr', 'tick',
            'limit', 'stop', 'target', 'setups', 'bandPct', 'odds', 'prevOdds', 'resultsOn', 'news')
PRICE_KEYS = ('close', 'atr', 'limit', 'stop', 'target')


def round_odds(odds: Mapping) -> dict:
    """4 decimals. time takes the difference, so the three add up to exactly 1."""
    target = round(odds['target'], SHARE_DIGITS)
    stop = round(odds['stop'], SHARE_DIGITS)
    time = round(1 - target - stop, SHARE_DIGITS)
    if target + stop + time != 1:
        time = 1 - target - stop
    return {'target': target, 'stop': stop, 'time': time,
            'timeQ': [round(q, SHARE_DIGITS) for q in odds['timeQ']],
            'avgR': round(odds['avgR'], SHARE_DIGITS), 'se': round(odds['se'], SHARE_DIGITS)}


def _by_hold(odds: Mapping) -> dict:
    return {h: round_odds(odds[h]) for h in HOLDS}


def market_info(signal_date: str, sessions: Sequence[str], official_until: str, model: dict, per_sek: float,
                index_closes: Sequence[float], share_above_200d: float) -> dict:
    """markets.NSE. sessions must reach 250 back and 65 ahead of the signal date.
    The entry session counts as session 1."""
    k = list(sessions).index(signal_date)
    if k + 1 < PAST or k + AHEAD >= len(sessions):
        raise ValueError('the sessions must reach 250 back and 65 ahead')
    listed = list(sessions[k + 1 - PAST : k + 1 + AHEAD])
    out = {
        'signalDate': signal_date,
        'entryDate': sessions[k + 1],
        'lastExitDate': {h: sessions[k + int(h)] for h in HOLDS},
        'sessions': listed,
    }
    provisional = next((d for d in listed if d > official_until), None)
    if provisional:
        out['provisionalFrom'] = provisional
    recent = index_closes[-200:]
    out.update(
        method=model['method'],
        beatsPar=bool(model['beatsPar']),
        par=_by_hold(model['par']),
        perSek=round(per_sek, SHARE_DIGITS),
        indexClose=round(index_closes[-1], PRICE_DIGITS),
        indexAbove200d=index_closes[-1] >= sum(recent) / len(recent),
        shareAbove200d=round(share_above_200d, SHARE_DIGITS),
    )
    return out


def _on_tick(price: float, tick: float) -> bool:
    steps = price / tick
    return abs(steps - round(steps)) < 1e-6


def _row(row: Mapping) -> dict:
    tick = row.get('tick')
    if not tick:
        raise ValueError(f'a row without tick: {row.get("symbol")}')
    for key in ('limit', 'stop', 'target'):
        if not _on_tick(row[key], tick):
            raise ValueError(f'{row["symbol"]}: {key} is not a multiple of the tick')
    out = dict(row)
    for key in PRICE_KEYS:
        out[key] = round(out[key], PRICE_DIGITS)
    out['tick'] = round(tick, PRICE_DIGITS)
    out['odds'] = _by_hold(row['odds'])
    if row.get('prevOdds'):
        out['prevOdds'] = _by_hold(row['prevOdds'])
    return {key: out[key] for key in ROW_KEYS if out.get(key) is not None}


def latest_file(market: dict, scanned: int, rows: list[dict], failed: list[dict], exchange_ok: bool,
                results_ok: bool) -> dict:
    return {
        'markets': {'NSE': market},
        'scanned': scanned,
        'failed': [{'symbol': f['symbol'], 'reason': f['reason']} for f in failed],
        'checkedWithExchange': bool(exchange_ok),
        'resultsChecked': bool(results_ok),
        'rows': [_row(row) for row in rows],
    }


def prices_file(rows: list[dict]) -> dict:
    """At most 250 bars per stock, each [open, high, low, close, volume]."""
    out = []
    for row in rows:
        bars = list(row['bars'])[-PAST:]
        entry = {
            'symbol': row['symbol'],
            'exchange': 'NSE',
            'sessions': [bar.date for bar in bars],
            'bars': [[round(b.open, PRICE_DIGITS), round(b.high, PRICE_DIGITS), round(b.low, PRICE_DIGITS),
                      round(b.close, PRICE_DIGITS), int(b.volume)] for b in bars],
            'splits': [{'date': d, 'ratio': r} for d, r in row.get('splits', ())],
            'dividends': [{'date': d, 'amount': a} for d, a in row.get('dividends', ())],
            'breaks': list(row.get('breaks', ())),
        }
        if row.get('leftOn'):
            entry['leftOn'] = row['leftOn']
        out.append(entry)
    return {'rows': out}


def _write_temporary(path: Path, value) -> Path:
    temporary = path.with_name(path.name + '.tmp')
    temporary.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')) + '\n')
    return temporary


def write_files(raw: Path, files: dict[str, dict]) -> None:
    """Writes every file under a temporary name first, then renames them, latest
    last. If a write fails, the old files stay as they were."""
    raw.mkdir(parents=True, exist_ok=True)
    names = sorted(files, key=lambda name: (name == 'latest', name))
    written = []
    try:
        for name in names:
            written.append((_write_temporary(raw / f'{name}.json', files[name]), raw / f'{name}.json'))
    except BaseException:
        for temporary, _ in written:
            temporary.unlink(missing_ok=True)
        raise
    for temporary, final in written:
        os.replace(temporary, final)
