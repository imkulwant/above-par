"""The nightly run: scans the Nifty 500, scores every stock, records the top 10
for each holding time, follows older plans to their end, and writes the data
files into .data-raw/.

Run as: PYTHONPATH=engine python3 -m swing.scan --raw .data-raw
The repository and its log are public, so the log is one line of counts and
never a symbol, a name, a price or a chance."""

import argparse
import json
import sys
import time
import zipfile
from collections import Counter
from collections.abc import Callable, Sequence
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from . import http
from .calendar import Calendar
from .events import EVENTS_URL, EventsError, parse_events
from .http import SourceError
from .news import NewsError, headlines, news_url
from .prices import (
    BREAKS,
    INDEX,
    RATE,
    PriceError,
    Quotes,
    after_cut,
    agrees,
    closes_on,
    fetch_chart,
    fill_if_on_scale,
    load_breaks,
    nse_url,
    on_sessions,
    parse_nse,
    parse_quotes,
    price_breaks,
    real_bars,
    thin_sessions,
)
from .publish import latest_file, market_info, prices_file, write_files
from .record import cost_r, day_average, month_of, pick, update_plan
from .score import score
from .setups import MIN_BARS, inputs, new_setups
from .ticks import entry_tick
from .trade import atr14, follow, make_plan
from .types import Bar
from .universe import BANDS_URL, INDEX_URL, Stock, UniverseError, parse_bands, parse_index, still_kept

MODEL = Path(__file__).parent.parent / 'model' / 'model.json'
CHART_RANGE = '2y'
# The run stops when more than this share of the list has no price or another price than the NSE.
MAX_FAILED = 0.3
# The late-holiday check looks at this many stocks.
HOLIDAY_SAMPLE = 10
# Signal days whose averages may still be missing: 60 sessions and 5 more, with some to spare.
AVERAGE_WINDOW = 70
# Sessions looked at for days that many stocks lack.
THIN_WINDOW = 300
RULE_HOLD = 20
# Headlines are given up for the night after this many failures in a row.
NEWS_GIVE_UP = 20
HOLDS = (5, 10, 20, 40, 60)
EXCHANGE = 'NSE'


class _Stop(Exception):
    def __init__(self, code: int, message: str):
        super().__init__(message)
        self.code = code


def _read(path: Path):
    return json.loads(path.read_text()) if path.exists() else None


def _bars_of(row: dict) -> list[Bar]:
    """A published prices row back into bars."""
    return [Bar(d, *b) for d, b in zip(row['sessions'], row['bars'])]


def _old_prices(row: dict) -> dict:
    out = {'symbol': row['symbol'], 'bars': _bars_of(row),
           'splits': [(s['date'], s['ratio']) for s in row['splits']],
           'dividends': [(d['date'], d['amount']) for d in row['dividends']], 'breaks': row['breaks']}
    if row.get('leftOn'):
        out['leftOn'] = row['leftOn']
    return out


def _sessions_until(calendar: Calendar, last: str, count: int) -> list[str]:
    first = (date.fromisoformat(last) - timedelta(days=int(count * 1.6) + 30)).isoformat()
    return calendar.between(first, last)[-count:]


def _ahead(calendar: Calendar, day: str, count: int) -> list[str]:
    out, current = [], day
    for _ in range(count):
        current = calendar.after(current, 1)
        out.append(current)
    return out


class _Run:
    def __init__(self, raw: Path, now: datetime, get: Callable[[str], bytes], at_least: int, breaks: Path,
                 model: Path):
        self.raw, self.now, self.get, self.at_least = raw, now, get, at_least
        self.breaks_path, self.model_path = breaks, model
        self.prev = _read(raw / 'latest.json')
        prev_prices = _read(raw / 'prices.json') or {'rows': []}
        self.prev_prices = {row['symbol']: row for row in prev_prices['rows']}
        self.prev_rows = {row['symbol']: row for row in (self.prev or {}).get('rows', [])}
        self.calendar = self._calendar()

    def _calendar(self) -> Calendar:
        """A late holiday found on an earlier evening stays out of the sessions."""
        calendar = Calendar.load()
        if not self.prev:
            return calendar
        market = self.prev['markets'][EXCHANGE]
        past = [d for d in market['sessions'] if d <= market['signalDate']]
        listed = set(past)
        missing = [d for d in calendar.between(past[0], market['signalDate']) if d not in listed]
        return calendar.without(missing)

    # 1 and 2: the signal date and the list
    def stocks(self) -> tuple[list[Stock], dict[str, str]]:
        try:
            stocks = parse_index(self.get(INDEX_URL), self.at_least)
        except (SourceError, UniverseError):
            if not self.prev:
                raise _Stop(1, 'the stock list could not be read and there is no earlier one')
            known = [Stock(r['symbol'], r['name'], r['industry']) for r in self.prev['rows']]
            seen = {s.symbol for s in known}
            known += [Stock(f['symbol'], f['symbol'], '') for f in self.prev['failed'] if f['symbol'] not in seen]
            stocks = sorted(known, key=lambda s: s.symbol)
        members = {s.symbol for s in stocks}
        left = {}
        for symbol, row in self.prev_prices.items():
            if symbol in members:
                continue
            left_on = row.get('leftOn') or self.signal
            if still_kept(left_on, self.signal, self.calendar):
                left[symbol] = left_on
        return stocks, left

    def run(self) -> int:
        started = time.monotonic()
        self.signal = self.calendar.last_ended(self.now)
        if self.prev and self.prev['markets'][EXCHANGE]['signalDate'] == self.signal:
            print(f'already published: {self.signal}')
            return 0
        model = json.loads(self.model_path.read_text())
        known_breaks = load_breaks(self.breaks_path)
        stocks, left = self.stocks()
        members = [s.symbol for s in stocks]

        # 3: the index and the NSE's file of the day
        try:
            index_bars = [b for b in parse_quotes(fetch_chart(self.get, INDEX, CHART_RANGE)).bars
                          if b.date <= self.signal]
        except (SourceError, PriceError):
            raise _Stop(1, 'the index did not answer. Nothing was published.')
        index_days = {b.date for b in index_bars}
        nse_day, nse_missing = None, False
        try:
            nse_day = parse_nse(self.get(nse_url(self.signal)))
        except SourceError as error:
            nse_missing = error.status == 404
        except (zipfile.BadZipFile, KeyError, StopIteration, ValueError):
            nse_day = None

        # 4: prices, one stock at a time
        quotes: dict[str, Quotes] = {}
        no_answer: list[str] = []
        order = members + sorted(left)
        for i, symbol in enumerate(order):
            try:
                q = parse_quotes(fetch_chart(self.get, symbol, CHART_RANGE))
                quotes[symbol] = q._replace(bars=[b for b in q.bars if b.date <= self.signal])
            except (SourceError, PriceError):
                no_answer.append(symbol)
                if sum(1 for s in no_answer if s in set(members)) > MAX_FAILED * len(members):
                    raise _Stop(1, f'too many stocks without a price: more than {MAX_FAILED:.0%}. '
                                   'Nothing was published.')
            if i + 1 == min(HOLIDAY_SAMPLE, len(members)) and nse_missing and self.signal not in index_days:
                sample = [quotes[s] for s in members[:HOLIDAY_SAMPLE] if s in quotes]
                if not any(b.date == self.signal and b.volume > 0 for q in sample for b in q.bars):
                    raise _Stop(0, f'{self.signal}: no prices and no NSE file, treated as a holiday. '
                                   'Nothing was published.')

        # 5: days that many stocks lack, then each stock
        recent = _sessions_until(self.calendar, self.signal, THIN_WINDOW)
        real = {s: [b for b in real_bars(q.bars, self.calendar) if b.date >= recent[0]] for s, q in quotes.items()}
        thin = thin_sessions(real, recent)
        files = {self.signal: nse_day} if nse_day is not None else {}
        holidays = []
        for day in thin:
            if day in files:
                continue
            try:
                files[day] = parse_nse(self.get(nse_url(day)))
            except SourceError as error:
                if error.status == 404 and day not in index_days and day != self.signal:
                    holidays.append(day)
            except (zipfile.BadZipFile, KeyError, StopIteration, ValueError):
                continue
        if holidays:
            self.calendar = self.calendar.without(holidays)
        sessions = _sessions_until(self.calendar, self.signal, 600)
        if sessions[-1] != self.signal:
            raise _Stop(0, f'{self.signal}: treated as a holiday. Nothing was published.')

        bars_of: dict[str, list[Bar]] = {}
        for symbol, q in quotes.items():
            bars = real_bars(q.bars, self.calendar)
            for day, by_symbol in sorted(files.items()):
                bars = fill_if_on_scale(bars, day, by_symbol.get(symbol), q.splits)
            bars_of[symbol] = bars

        index_closes = closes_on(index_bars, sessions)
        entry = self.calendar.after(self.signal, 1)
        prev_signal = self.prev['markets'][EXCHANGE]['signalDate'] if self.prev else None
        prev_is_yesterday = prev_signal == sessions[-2]
        try:
            bands = parse_bands(self.get(BANDS_URL))
        except (SourceError, UniverseError):
            bands = {s: r.get('bandPct') for s, r in self.prev_rows.items()}
        try:
            events, results_ok = parse_events(self.get(EVENTS_URL), entry), True
        except (SourceError, EventsError):
            events, results_ok = {}, False

        rows, failed, price_rows, follow_data = [], [], [], {}
        names = {s.symbol: s for s in stocks}
        for symbol in order:
            is_member = symbol in names
            if symbol not in bars_of:
                if is_member:
                    failed.append({'symbol': symbol, 'reason': 'no_price'})
                    old = self.prev_rows.get(symbol)
                    if old is not None:
                        rows.append({**{k: v for k, v in old.items() if k != 'prevOdds'},
                                     'oldSignalDate': old.get('oldSignalDate') or prev_signal})
                if symbol in self.prev_prices:
                    price_rows.append(_old_prices(self.prev_prices[symbol]))
                continue
            q, bars = quotes[symbol], bars_of[symbol]
            found = price_breaks(symbol, bars, known_breaks)
            follow_data[symbol] = (bars, q.splits, found)
            cut = after_cut(symbol, bars, known_breaks)
            listed_breaks = sorted({d for d, kind in found if kind != 'real' and d >= (cut[0].date if cut else '')})
            price_row = {'symbol': symbol, 'bars': cut, 'splits': q.splits, 'dividends': q.dividends,
                         'breaks': listed_breaks}
            if not is_member:
                price_rows.append({**price_row, 'leftOn': left[symbol]})
                continue
            today = cut[-1] if cut and cut[-1].date == self.signal else None
            if today is None:
                failed.append({'symbol': symbol, 'reason': 'no_price'})
                old = self.prev_rows.get(symbol)
                if old is not None:
                    rows.append({**{k: v for k, v in old.items() if k != 'prevOdds'},
                                 'oldSignalDate': old.get('oldSignalDate') or prev_signal})
                price_rows.append(price_row)
                continue
            check = nse_day.get(symbol) if nse_day else None
            if check is not None and not agrees(today, check):
                failed.append({'symbol': symbol, 'reason': 'mismatch'})
                price_rows.append({**price_row, 'bars': cut[:-1]})
                continue
            if any(kind is None for _, kind in found):
                failed.append({'symbol': symbol, 'reason': 'price_break'})
                price_rows.append(price_row)
                continue
            price_rows.append(price_row)
            if len(cut) < MIN_BARS:
                failed.append({'symbol': symbol, 'reason': 'too_new'})
                continue
            k = len(sessions) - 1
            values = inputs(cut[-MIN_BARS:], index_closes[k + 1 - MIN_BARS : k + 1])
            atr = atr14(cut[-MIN_BARS:])
            tick = entry_tick(cut, entry)
            plan = make_plan(today.close, atr, tick, RULE_HOLD)
            setups = new_setups([b.close for b in cut])
            stock = names[symbol]
            row = {'symbol': symbol, 'name': stock.name, 'kind': 'stock', 'exchange': EXCHANGE, 'currency': 'INR',
                   'industry': stock.industry, 'close': today.close, 'atr': atr, 'tick': tick,
                   'limit': plan.limit, 'stop': plan.stop, 'target': plan.target, 'setups': setups,
                   'odds': score(model, setups, values)}
            if bands.get(symbol) is not None:
                row['bandPct'] = bands[symbol]
            old = self.prev_rows.get(symbol)
            if prev_is_yesterday and old is not None and not old.get('oldSignalDate'):
                row['prevOdds'] = old['odds']
            if symbol in events:
                row['resultsOn'] = events[symbol]
            rows.append(row)

        counted = sum(1 for f in failed if f['reason'] in ('no_price', 'mismatch'))
        if counted > MAX_FAILED * len(members):
            raise _Stop(1, f'too many stocks without a price: more than {MAX_FAILED:.0%}. Nothing was published.')

        try:
            per_sek = parse_quotes(fetch_chart(self.get, RATE, '5d')).bars[-1].close
        except (SourceError, PriceError, IndexError):
            if not self.prev:
                raise _Stop(1, 'the exchange rate could not be read and there is no earlier one')
            per_sek = self.prev['markets'][EXCHANGE]['perSek']
        fresh = [r for r in rows if not r.get('oldSignalDate')]
        above = [r for r in fresh if r['close'] >= sum(b.close for b in bars_of[r['symbol']][-200:]) / 200]
        share = len(above) / len(fresh) if fresh else 0.0
        listed = sessions[-250:] + _ahead(self.calendar, self.signal, 65)
        market = market_info(self.signal, listed, self.calendar.official_until, model, per_sek,
                             index_closes, share)
        rows.sort(key=lambda r: r['symbol'])
        latest = latest_file(market, len(members), rows, sorted(failed, key=lambda f: f['symbol']),
                             nse_day is not None, results_ok)

        # 8: the record
        records = {p.stem: json.loads(p.read_text()) for p in sorted(self.raw.glob('record-*.json'))}
        for record in records.values():
            record['plans'] = [
                update_plan(plan, {b.date: b for b in follow_data[plan['symbol']][0]}, sessions,
                            follow_data[plan['symbol']][1], follow_data[plan['symbol']][2])
                if plan['symbol'] in follow_data else plan
                for plan in record['plans']
            ]
        self._averages(records, sessions, follow_data, set(members))
        month = month_of(self.signal)
        record = records.setdefault(month, {'plans': [], 'days': []})
        ids = {p['id'] for r in records.values() for p in r['plans']}
        par = latest['markets'][EXCHANGE]['par']
        record['plans'] += [p for p in pick(latest['rows'], par, self.signal, entry) if p['id'] not in ids]

        # 9: headlines, last, once every plan is ready. They change no plan.
        self._headlines(latest['rows'])

        # 10: write everything at once
        price_rows.sort(key=lambda r: r['symbol'])
        write_files(self.raw, {'latest': latest, 'prices': prices_file(price_rows), **records})
        # The small file of Phase 1. Without it here, seal.mjs drops it from the manifest.
        (self.raw / 'probe.json').unlink(missing_ok=True)
        reasons = Counter(f['reason'] for f in failed)
        detail = ', '.join(f'{reason} {reasons[reason]}' for reason in sorted(reasons))
        published = sum(1 for r in rows if not r.get('oldSignalDate'))
        print(f'{self.signal}: scanned {len(members)}, published {published}, failed {len(failed)} ({detail}), '
              f'exchange {"yes" if nse_day is not None else "no"}, results {"yes" if results_ok else "no"}, '
              f'method {model["method"]}, {round(time.monotonic() - started)} s')
        return 0

    def _headlines(self, rows: list[dict]) -> None:
        """Adds `news` to the rows of today that have recent headlines. A
        failure leaves that row without, and 20 in a row end the asking."""
        failures = 0
        for row in rows:
            if row.get('oldSignalDate'):
                continue
            if failures >= NEWS_GIVE_UP:
                break
            try:
                items = headlines(self.get(news_url(row['symbol'])), row['symbol'], self.now)
            except (SourceError, NewsError):
                failures += 1
                continue
            failures = 0
            if items:
                row['news'] = items

    def _averages(self, records: dict, sessions: list[str], follow_data: dict, members: set[str]) -> None:
        """Adds the average of every scanned stock for each signal day that has ended."""
        position = {d: k for k, d in enumerate(sessions)}
        recent = set(sessions[-AVERAGE_WINDOW:])
        days = sorted({p['signalDate'] for r in records.values() for p in r['plans']} & recent)
        for day in days:
            record = records[month_of(day)]
            done = {(d['signalDate'], d['hold']) for d in record['days']}
            k = position[day]
            for hold in HOLDS:
                if (day, hold) in done:
                    continue
                outcomes = []
                for symbol in sorted(members & set(follow_data)):
                    bars = follow_data[symbol][0]
                    i = next((j for j, b in enumerate(bars) if b.date == day), None)
                    if i is None or i + 1 < MIN_BARS:
                        continue
                    known = bars[i + 1 - MIN_BARS : i + 1]
                    atr = atr14(known)
                    if atr <= 0:
                        continue
                    plan = make_plan(bars[i].close, atr, entry_tick(bars[: i + 1], sessions[k + 1]), hold)
                    outcome = follow(plan, on_sessions(bars, sessions[k + 1 : k + 1 + hold + 5]))
                    outcomes.append((outcome, cost_r(plan.limit, atr)))
                if not outcomes:
                    continue
                ended = all(o.status in ('closed', 'not_filled') for o, _ in outcomes)
                late = len(sessions) - 1 - k >= hold + 5
                average = day_average(outcomes) if ended or late else None
                if average is not None:
                    record['days'].append({'signalDate': day, 'exchange': EXCHANGE, 'hold': hold,
                                           'averageR': round(average['averageR'], 4),
                                           'profitRate': round(average['profitRate'], 4)})
            record['days'].sort(key=lambda d: (d['signalDate'], d['hold']))


def run(raw: Path, now: datetime, get: Callable[[str], bytes], *, at_least: int = 400,
        breaks: Path = BREAKS, model: Path = MODEL) -> int:
    """0 when it wrote new files and when there was nothing to publish, 1 when it
    failed. Unless it publishes, it touches no file."""
    try:
        return _Run(raw, now, get, at_least, breaks, model).run()
    except _Stop as stop:
        print(stop, file=sys.stderr if stop.code else sys.stdout)
        return stop.code


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description='The nightly run.')
    parser.add_argument('--raw', required=True, help='folder of the readable data files')
    args = parser.parse_args(argv)
    return run(Path(args.raw), datetime.now(timezone.utc), http.get)


if __name__ == '__main__':
    sys.exit(main())
