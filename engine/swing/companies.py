"""Company figures from Yahoo's fundamentals-timeseries, one company at a time,
and the rules that choose among them. See "Company facts and rating" in
docs/PLAN.md. Amounts are plain rupees; only the app turns them into crore.

A figure that cannot be trusted becomes `{'missing': ...}`, never a guess.

The weekly run, after the nightly scan on Fridays:
    PYTHONPATH=engine python3 -m swing.companies --raw .data-raw [--force] [--show SYMBOL ...]"""

import argparse
import csv
import json
import math
import sys
import urllib.parse
from collections.abc import Callable, Sequence
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import NamedTuple

from . import http
from .http import SourceError
from .prices import PriceError, fetch_chart, parse_quotes
from .publish import write_files
from .rating import FINANCIAL, group_of, merge_small, rate

URL = 'https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries'
# 1 Jan 2010: earlier than anything Yahoo keeps.
START = 1262304000

# Only the types that returned data in the probe of 26 Dec 2026. TotalRevenue,
# EPS, market value and PE return nothing for Indian companies.
TYPES = (
    *(f'{prefix}{name}' for prefix in ('quarterly', 'annual', 'trailing') for name in ('OperatingRevenue', 'NetIncome')),
    *(f'{prefix}{name}' for prefix in ('annual', 'trailing') for name in ('FreeCashFlow', 'OperatingCashFlow')),
    'annualGrossProfit',
    'annualOperatingIncome',
    *(
        f'{prefix}{name}'
        for prefix in ('quarterly', 'annual')
        for name in ('TotalDebt', 'StockholdersEquity', 'TotalAssets', 'OrdinarySharesNumber')
    ),
)
# Counts, not money: never converted.
SHARE_TYPES = ('quarterlyOrdinarySharesNumber', 'annualOrdinarySharesNumber')
CURRENCIES = ('INR', 'USD')

FIGURE_KEYS = (
    'marketValue',
    'shares',
    'revenue',
    'netIncome',
    'eps',
    'freeCashFlow',
    'revenueGrowth1y',
    'revenueGrowth3y',
    'netIncomeGrowth1y',
    'netIncomeGrowth3y',
    'equityGrowth1y',
    'grossMargin',
    'operatingMargin',
    'netMargin',
    'returnOnEquity',
    'returnOnAssets',
    'debt',
    'equity',
    'debtToEquity',
    'cashFlowToDebt',
    'equityToAssets',
    'priceToEarnings',
    'priceToSales',
    'priceToFreeCashFlow',
    'priceToBook',
)

# A figure that ends longer ago than this is not shown.
STALE_MONTHS = 15
# Four quarters of revenue confirm Yahoo's own sum only if they lie within
# this many days and add up to within REVENUE_MATCH of it.
QUARTERS_WITHIN = 370
REVENUE_MATCH = 0.02
# Financial years compared for growth may end this many days off.
YEAR_SLACK = 15
RATIO_DIGITS = 6
EPS_DIGITS = 2

NOT_AVAILABLE = 'notAvailable'
NO_PROFIT = 'noProfit'
NEGATIVE_EQUITY = 'negativeEquity'


class Point(NamedTuple):
    date: str
    value: float
    currency: str


Series = dict[str, list[Point]]  # 'annualNetIncome' -> oldest first


class CompanyError(Exception):
    """An answer that holds no company figures."""


class NoRate(CompanyError):
    """Figures in dollars, but no rate to turn them into rupees."""


def timeseries_url(symbol: str, now: int) -> str:
    name = urllib.parse.quote(f'{symbol}.NS', safe='')
    return f'{URL}/{name}?symbol={name}&type={",".join(TYPES)}&period1={START}&period2={now}'


def parse_series(data: bytes) -> Series:
    """Every type that has points, oldest first. A `null` in a list, a type
    that is missing and a point without a date or a number are skipped."""
    try:
        answer = json.loads(data)['timeseries']
        results = answer['result']
        error = answer.get('error')
    except (ValueError, KeyError, TypeError, AttributeError) as failure:
        raise CompanyError('the answer holds no figures') from failure
    if error or not isinstance(results, list):
        raise CompanyError('the answer holds no figures')
    series: Series = {}
    for item in results:
        try:
            key = item['meta']['type'][0]
        except (KeyError, IndexError, TypeError):
            continue
        if key not in TYPES:
            continue
        found = []
        for entry in item.get(key) or []:
            try:
                day = date.fromisoformat(entry['asOfDate']).isoformat()
                value = float(entry['reportedValue']['raw'])
                currency = str(entry.get('currencyCode') or 'INR')
            except (KeyError, TypeError, ValueError, AttributeError):
                continue
            if math.isfinite(value):
                found.append(Point(day, value, currency))
        if found:
            series[key] = sorted(found, key=lambda point: point.date)
    return series


def _months_before(day: date, months: int) -> date:
    index = day.year * 12 + day.month - 1 - months
    year, month = divmod(index, 12)
    following = date(year + (month + 1) // 12, (month + 1) % 12 + 1, 1)
    return date(year, month + 1, min(day.day, (following - timedelta(days=1)).day))


def _years_before(day: date, years: int) -> date:
    try:
        return day.replace(year=day.year - years)
    except ValueError:  # 29 February
        return day.replace(year=day.year - years, day=28)


def _days(a: str, b: str) -> int:
    return (date.fromisoformat(b) - date.fromisoformat(a)).days


def _value(value: float, period_end: str, period: str) -> dict:
    return {'value': value, 'periodEnd': period_end, 'period': period}


def _missing(reason: str = NOT_AVAILABLE) -> dict:
    return {'missing': reason}


def _ratio(value: float, period_end: str, period: str) -> dict:
    if not math.isfinite(value):
        return _missing()
    return _value(round(value, RATIO_DIGITS), period_end, period)


def figures(
    series: Series,
    close: float,
    splits: Sequence[tuple[str, float]],
    usd_inr: float | None,
    today: str,
) -> tuple[dict[str, dict], str]:
    """Every FigureKey -> Figure, and the currency the company reports in.
    Raises NoRate when the figures are in dollars and `usd_inr` is None."""
    series = {
        key: [p for p in points if key in SHARE_TYPES or p.currency in CURRENCIES] for key, points in series.items()
    }
    reported = (
        'USD'
        if any(p.currency == 'USD' for key, points in series.items() if key not in SHARE_TYPES for p in points)
        else 'INR'
    )
    if reported == 'USD' and usd_inr is None:
        raise NoRate('figures in dollars without a rate')
    cutoff = _months_before(date.fromisoformat(today), STALE_MONTHS).isoformat()

    def rupees(point: Point) -> float:
        return point.value * usd_inr if point.currency == 'USD' and usd_inr is not None else point.value

    def last(key: str) -> Point | None:
        points = series.get(key)
        return points[-1] if points else None

    def fresh(point: Point | None) -> Point | None:
        return point if point is not None and point.date >= cutoff else None

    def flow(name: str) -> tuple[Point, str] | None:
        """The newer of four quarters and the last year. On the same date, the year."""
        trailing, annual = last(f'trailing{name}'), last(f'annual{name}')
        if annual is not None and (trailing is None or annual.date >= trailing.date):
            chosen = (annual, 'year')
        elif trailing is not None:
            chosen = (trailing, 'fourQuarters')
        else:
            return None
        return chosen if fresh(chosen[0]) else None

    def quarters_match(trailing: Point) -> bool:
        quarters = [q for q in series.get('quarterlyOperatingRevenue', []) if q.date <= trailing.date][-4:]
        if len(quarters) < 4 or quarters[-1].date != trailing.date:
            return False
        if any(q.currency != trailing.currency for q in quarters):
            return False
        # The first quarter starts three months before it ends.
        start = _months_before(date.fromisoformat(quarters[0].date), 3).isoformat()
        if _days(start, trailing.date) > QUARTERS_WITHIN:
            return False
        return abs(sum(q.value for q in quarters) - trailing.value) <= REVENUE_MATCH * abs(trailing.value)

    def revenue_flow() -> tuple[Point, str] | None:
        trailing, annual = last('trailingOperatingRevenue'), last('annualOperatingRevenue')
        if trailing is not None and (annual is None or trailing.date > annual.date) and quarters_match(trailing):
            chosen = (trailing, 'fourQuarters')
        elif annual is not None:
            chosen = (annual, 'year')
        else:
            return None
        return chosen if fresh(chosen[0]) else None

    def newest(name: str) -> Point | None:
        """The newest of the quarterly and the annual balance sheet."""
        found = [p for p in (last(f'quarterly{name}'), last(f'annual{name}')) if p is not None]
        return fresh(max(found, key=lambda p: p.date)) if found else None

    def on_dates(name: str) -> dict[str, Point]:
        return {p.date: p for p in series.get(f'annual{name}', []) + series.get(f'quarterly{name}', [])}

    def both(first: str, second: str) -> tuple[Point, Point] | None:
        """The newest date on which both are known."""
        a, b = on_dates(first), on_dates(second)
        common = [day for day in sorted(set(a) & set(b)) if a[day].currency == b[day].currency]
        if not common or common[-1] < cutoff:
            return None
        return a[common[-1]], b[common[-1]]

    def growth(name: str, years: int) -> dict:
        points = series.get(f'annual{name}', [])
        end = fresh(points[-1]) if points else None
        if end is None:
            return _missing()
        target = _years_before(date.fromisoformat(end.date), years)
        start = next(
            (p for p in reversed(points[:-1]) if abs((date.fromisoformat(p.date) - target).days) <= YEAR_SLACK),
            None,
        )
        # Growth from a loss, or from nothing, says nothing.
        if start is None or start.currency != end.currency or start.value <= 0:
            return _missing()
        change = end.value / start.value
        if years == 1:
            return _ratio(change - 1, end.date, 'year')
        if change < 0:
            return _missing(NO_PROFIT)
        return _ratio(change ** (1 / years) - 1, end.date, 'year')

    result: dict[str, dict] = {key: _missing() for key in FIGURE_KEYS}

    def amount(key: str, chosen: tuple[Point, str] | None) -> None:
        if chosen is not None:
            point, period = chosen
            result[key] = _value(round(rupees(point)), point.date, period)

    revenue = revenue_flow()
    net_income = flow('NetIncome')
    free_cash_flow = flow('FreeCashFlow')
    operating_cash_flow = flow('OperatingCashFlow')
    debt = newest('TotalDebt')
    equity = newest('StockholdersEquity')
    shares_point = newest('OrdinarySharesNumber')

    amount('revenue', revenue)
    amount('netIncome', net_income)
    amount('freeCashFlow', free_cash_flow)
    amount('debt', debt and (debt, 'date'))
    amount('equity', equity and (equity, 'date'))

    # A split after the report is not in the count yet.
    shares = None
    if shares_point is not None and shares_point.value > 0:
        shares = shares_point.value * math.prod(ratio for day, ratio in splits if day > shares_point.date)
        result['shares'] = _value(round(shares), shares_point.date, 'date')
    market_value = shares * close if shares is not None and close > 0 else None
    if market_value is not None:
        result['marketValue'] = _value(round(market_value), shares_point.date, 'date')

    if net_income is not None and shares is not None:
        point, period = net_income
        result['eps'] = _value(round(rupees(point) / shares, EPS_DIGITS), point.date, period)

    for key, name in (
        ('revenueGrowth1y', 'OperatingRevenue'),
        ('netIncomeGrowth1y', 'NetIncome'),
        ('equityGrowth1y', 'StockholdersEquity'),
    ):
        result[key] = growth(name, 1)
    result['revenueGrowth3y'] = growth('OperatingRevenue', 3)
    result['netIncomeGrowth3y'] = growth('NetIncome', 3)

    # Margins and returns: the last financial year only, both from that year.
    year_ends = [p.date for p in (last('annualOperatingRevenue'), last('annualNetIncome')) if p is not None]
    year_end = max(year_ends) if year_ends else None

    def of_year(name: str) -> Point | None:
        if year_end is None or year_end < cutoff:
            return None
        return next((p for p in series.get(f'annual{name}', []) if p.date == year_end), None)

    sales = of_year('OperatingRevenue')
    for key, name in (('grossMargin', 'GrossProfit'), ('operatingMargin', 'OperatingIncome'), ('netMargin', 'NetIncome')):
        part = of_year(name)
        if part is not None and sales is not None and sales.value > 0 and part.currency == sales.currency:
            result[key] = _ratio(part.value / sales.value, year_end, 'year')
    income = of_year('NetIncome')
    year_equity = of_year('StockholdersEquity')
    if income is not None and year_equity is not None and income.currency == year_equity.currency:
        if year_equity.value < 0:
            result['returnOnEquity'] = _missing(NEGATIVE_EQUITY)
        elif year_equity.value > 0:
            result['returnOnEquity'] = _ratio(income.value / year_equity.value, year_end, 'year')
    elif year_equity is not None and year_equity.value < 0:
        result['returnOnEquity'] = _missing(NEGATIVE_EQUITY)
    assets = of_year('TotalAssets')
    if income is not None and assets is not None and assets.value > 0 and income.currency == assets.currency:
        result['returnOnAssets'] = _ratio(income.value / assets.value, year_end, 'year')

    # Health.
    pair = both('TotalDebt', 'StockholdersEquity')
    if pair is not None:
        owed, own = pair
        if own.value < 0:
            result['debtToEquity'] = _missing(NEGATIVE_EQUITY)
        elif own.value > 0:
            result['debtToEquity'] = _ratio(owed.value / own.value, own.date, 'date')
    elif equity is not None and equity.value < 0:
        result['debtToEquity'] = _missing(NEGATIVE_EQUITY)
    pair = both('StockholdersEquity', 'TotalAssets')
    if pair is not None and pair[1].value > 0:
        result['equityToAssets'] = _ratio(pair[0].value / pair[1].value, pair[0].date, 'date')
    if operating_cash_flow is not None and debt is not None and debt.value > 0:
        point, period = operating_cash_flow
        result['cashFlowToDebt'] = _ratio(rupees(point) / rupees(debt), point.date, period)

    # Valuation: the market value against the figures above, all in rupees.
    if net_income is not None:
        point, period = net_income
        if point.value <= 0:
            result['priceToEarnings'] = _missing(NO_PROFIT)
        elif market_value is not None:
            result['priceToEarnings'] = _ratio(market_value / rupees(point), point.date, period)
    for key, chosen in (('priceToSales', revenue), ('priceToFreeCashFlow', free_cash_flow)):
        if chosen is not None and market_value is not None and chosen[0].value > 0:
            point, period = chosen
            result[key] = _ratio(market_value / rupees(point), point.date, period)
    if equity is not None:
        if equity.value < 0:
            result['priceToBook'] = _missing(NEGATIVE_EQUITY)
        elif equity.value > 0 and market_value is not None:
            result['priceToBook'] = _ratio(market_value / rupees(equity), equity.date, 'date')

    return result, reported


# The weekly run.

EXCHANGE = 'NSE'
FILE = 'companies'
DOLLAR_RATE = 'INR=X'  # rupees for one dollar
FINANCIALS = Path(__file__).parent.parent / 'data' / 'financials.csv'
# More failures than this share keep the previous file.
MAX_FAILED = 0.30
FRIDAY = 4
# On another day a file this old is renewed, which covers a Friday holiday.
LATE_AFTER_DAYS = 8
# An answer without any of these holds nothing to show.
CORE_TYPES = (
    'annualOperatingRevenue',
    'trailingOperatingRevenue',
    'annualNetIncome',
    'trailingNetIncome',
    'annualStockholdersEquity',
    'quarterlyStockholdersEquity',
    *SHARE_TYPES,
)


def due(as_of: str | None, signal_date: str) -> bool:
    """Whether the weekly file should be renewed on this signal day."""
    if as_of is None:
        return True
    signal = date.fromisoformat(signal_date)
    if signal.weekday() == FRIDAY:
        return as_of != signal_date
    return (signal - date.fromisoformat(as_of)).days >= LATE_AFTER_DAYS


def load_financials(path: Path = FINANCIALS) -> dict[str, str]:
    with path.open(newline='', encoding='utf-8') as file:
        return {row['symbol']: row['kind'] for row in csv.DictReader(file)}


def _read_json(path: Path):
    return json.loads(path.read_text(encoding='utf-8')) if path.exists() else None


def _dollar_rate(get: Callable[[str], bytes]) -> float | None:
    try:
        return parse_quotes(fetch_chart(get, DOLLAR_RATE, '5d')).bars[-1].close
    except (SourceError, PriceError, IndexError):
        return None


class _Stocks(NamedTuple):
    signal: str
    rows: dict[str, dict]  # symbol -> latest row
    splits: dict[str, list[tuple[str, float]]]


def _stocks(raw: Path) -> _Stocks | None:
    latest = _read_json(raw / 'latest.json')
    if latest is None:
        return None
    prices = _read_json(raw / 'prices.json') or {'rows': []}
    return _Stocks(
        latest['markets'][EXCHANGE]['signalDate'],
        {row['symbol']: row for row in latest['rows']},
        {row['symbol']: [(s['date'], s['ratio']) for s in row.get('splits', [])] for row in prices['rows']},
    )


def _read_company(get, stocks: _Stocks, symbol: str, usd_inr: float | None, now: datetime):
    series = parse_series(get(timeseries_url(symbol, int(now.timestamp()))))
    if not any(key in series for key in CORE_TYPES):
        raise CompanyError('no figures in the answer')
    return figures(series, stocks.rows[symbol]['close'], stocks.splits.get(symbol, []), usd_inr, stocks.signal)


AMOUNTS = ('marketValue', 'revenue', 'netIncome', 'freeCashFlow', 'debt', 'equity')
PERIOD_WORDS = {'fourQuarters': 'four quarters to', 'year': 'year to', 'date': 'on'}


def _shown(key: str, figure: dict) -> str:
    if 'missing' in figure:
        return f'{key:<20} {figure["missing"]}'
    value = figure['value']
    if key in AMOUNTS:
        text = f'{value / 10_000_000:,.2f} crore'
    elif key == 'shares':
        text = f'{value:,}'
    elif key == 'eps':
        text = f'{value:,.2f} rupees'
    else:
        text = f'{value:.4f}'
    return f'{key:<20} {text:>22}  {PERIOD_WORDS[figure["period"]]} {figure["periodEnd"]}'


def _show(get, stocks: _Stocks, symbols: Sequence[str], now: datetime) -> int:
    """Prints the figures of the named companies, to compare with their reports."""
    usd_inr = _dollar_rate(get)
    for symbol in symbols:
        if symbol not in stocks.rows:
            print(f'{symbol}: not in latest.json')
            continue
        try:
            result, reported = _read_company(get, stocks, symbol, usd_inr, now)
        except (SourceError, CompanyError) as error:
            print(f'{symbol}: {error}')
            continue
        print(f'{symbol}, reported in {reported}')
        for key in FIGURE_KEYS:
            print(f'  {_shown(key, result[key])}')
    return 0


def run(
    raw: Path,
    now: datetime,
    get: Callable[[str], bytes],
    *,
    force: bool = False,
    show: Sequence[str] = (),
    financials: Path = FINANCIALS,
) -> int:
    """0 when the file was renewed or not due, 1 when it was kept because
    too much failed. The log names no company and no figure."""
    stocks = _stocks(raw)
    if stocks is None:
        print('companies: no latest.json. Run the scan first.', file=sys.stderr)
        return 1
    if show:
        return _show(get, stocks, show, now)
    previous = _read_json(raw / f'{FILE}.json')
    if not force and not due(previous and previous.get('asOf'), stocks.signal):
        print(f'companies {stocks.signal}: not due')
        return 0

    usd_inr = _dollar_rate(get)
    kinds = load_financials(financials)
    earlier = {row['symbol']: row for row in (previous or {}).get('rows', [])}
    rows, read, kept, failed, unlisted, left_out = [], 0, 0, 0, 0, 0
    for symbol in sorted(stocks.rows):
        placed = group_of(symbol, stocks.rows[symbol]['industry'], kinds)
        if placed is None:
            unlisted += 1
        try:
            result, reported = _read_company(get, stocks, symbol, usd_inr, now)
            read += 1
        except (SourceError, CompanyError):
            # Includes dollar reporters when the rate could not be read.
            failed += 1
            if symbol not in earlier:
                left_out += 1
                continue
            result, reported = earlier[symbol]['figures'], earlier[symbol]['reportedIn']
            kept += 1
        group, kind = placed if placed is not None else (None, 'company')
        rows.append({'symbol': symbol, 'group': group, 'kind': kind, 'reportedIn': reported, 'figures': result})

    if failed > MAX_FAILED * len(stocks.rows):
        print(
            f'companies {stocks.signal}: {failed} of {len(stocks.rows)} could not be read, '
            f'more than {MAX_FAILED:.0%}. The previous file was kept.',
            file=sys.stderr,
        )
        return 1

    rows = merge_small(rows)
    grades = rate(rows)
    write_files(raw, {FILE: {
        'asOf': stocks.signal,
        'rows': [
            {
                'symbol': row['symbol'],
                'exchange': EXCHANGE,
                # A financial company missing from financials.csv has no grades
                # until it is added.
                'group': row['group'] or FINANCIAL,
                'kind': row['kind'],
                'reportedIn': row['reportedIn'],
                'figures': row['figures'],
                'grades': grades[row['symbol']],
            }
            for row in rows
        ],
    }})
    line = f'companies {stocks.signal}: {read} read, {kept} kept, {unlisted} not in financials.csv'
    print(line + (f', {left_out} left out' if left_out else ''))
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description='The weekly company figures.')
    parser.add_argument('--raw', required=True, help='folder of the readable data files')
    parser.add_argument('--force', action='store_true', help='renew the file even when it is not due')
    parser.add_argument('--show', nargs='+', metavar='SYMBOL', default=(), help='print these companies, write nothing')
    args = parser.parse_args(argv)
    return run(Path(args.raw), datetime.now(timezone.utc), http.get, force=args.force, show=args.show)


if __name__ == '__main__':
    sys.exit(main())
