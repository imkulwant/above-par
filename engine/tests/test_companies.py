import contextlib
import io
import json
import tempfile
import unittest
import urllib.parse
from datetime import datetime, timezone
from pathlib import Path

from swing.companies import (
    FIGURE_KEYS,
    TYPES,
    CompanyError,
    NoRate,
    Point,
    due,
    figures,
    parse_series,
    run as run_companies,
    timeseries_url,
)
from swing.http import SourceError
from swing.types import Bar
from tests.fakes import chart

FIXTURES = Path(__file__).parent / 'fixtures'
TODAY = '2026-12-26'
BN = 1_000_000_000
M = 1_000_000
NOT_AVAILABLE = {'missing': 'notAvailable'}
NO_PROFIT = {'missing': 'noProfit'}
NEGATIVE_EQUITY = {'missing': 'negativeEquity'}


def points(*pairs, currency='INR'):
    return [Point(day, value, currency) for day, value in pairs]


def recorded():
    """The figures of the recorded company, as Yahoo gave them, in billions."""
    return {
        'trailingOperatingRevenue': points(('2026-09-30', 971.54 * BN)),
        'quarterlyOperatingRevenue': points(
            ('2025-12-31', 249.15 * BN),
            ('2026-03-31', 206.07 * BN),
            ('2026-06-30', 207.87 * BN),
            ('2026-09-30', 203.37 * BN),
        ),
        'annualOperatingRevenue': points(('2025-03-31', 602.98 * BN), ('2026-03-31', 873.05 * BN)),
        'trailingNetIncome': points(('2026-09-30', 70.32 * BN)),
        'annualNetIncome': points(
            ('2023-03-31', 32.50 * BN),
            ('2024-03-31', 34.96 * BN),
            ('2025-03-31', 33.37 * BN),
            ('2026-03-31', 50.73 * BN),
        ),
        'annualOperatingIncome': points(('2026-03-31', 75.54 * BN)),
        'annualStockholdersEquity': points(('2026-03-31', 157.03 * BN)),
        'quarterlyStockholdersEquity': points(('2026-09-30', 182.63 * BN)),
        'quarterlyTotalDebt': points(('2026-09-30', 399.16 * BN)),
        'quarterlyTotalAssets': points(('2026-09-30', 718.06 * BN)),
        'annualTotalAssets': points(('2026-03-31', 605.61 * BN)),
        'trailingFreeCashFlow': points(('2026-09-30', -100.82 * BN)),
        'trailingOperatingCashFlow': points(('2026-09-30', -90.31 * BN)),
        'quarterlyOrdinarySharesNumber': points(('2026-09-30', 887_312_335)),
    }


def run(series, close=3000.0, splits=(), usd_inr=None, today=TODAY):
    result, _ = figures(series, close, list(splits), usd_inr, today)
    return result


class FigureCase(unittest.TestCase):
    def assertFigure(self, figure, value, period_end, period, places=4):
        self.assertEqual(set(figure), {'value', 'periodEnd', 'period'}, figure)
        self.assertAlmostEqual(figure['value'], value, places=places)
        self.assertEqual((figure['periodEnd'], figure['period']), (period_end, period))


class AddressTest(unittest.TestCase):
    def test_address(self):
        url = timeseries_url('M&M', 1_798_000_000)
        self.assertTrue(
            url.startswith(
                'https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/'
                'M%26M.NS?symbol=M%26M.NS&type='
            ),
            url,
        )
        self.assertTrue(url.endswith('&period1=1262304000&period2=1798000000'), url)
        asked = url.split('&type=')[1].split('&')[0].split(',')
        self.assertEqual(asked, list(TYPES))

    def test_only_the_types_that_answered_in_the_probe(self):
        self.assertEqual(len(TYPES), 20)
        self.assertIn('quarterlyOperatingRevenue', TYPES)
        self.assertIn('trailingFreeCashFlow', TYPES)
        self.assertNotIn('quarterlyFreeCashFlow', TYPES)
        self.assertNotIn('annualTotalRevenue', TYPES)


class ChoiceTest(FigureCase):
    def test_revenue_that_does_not_match_its_quarters(self):
        # The four quarters add up to 866.46 bn, 10.8% below the 971.54 bn.
        result = run(recorded())
        self.assertEqual(result['revenue'], {'value': 873_050_000_000, 'periodEnd': '2026-03-31', 'period': 'year'})

    def test_net_income_is_still_the_newer_one(self):
        result = run(recorded())
        self.assertEqual(
            result['netIncome'], {'value': 70_320_000_000, 'periodEnd': '2026-09-30', 'period': 'fourQuarters'}
        )
        self.assertFigure(result['eps'], 79.25, '2026-09-30', 'fourQuarters', places=2)

    def test_margins_and_return_use_the_last_financial_year(self):
        result = run(recorded())
        self.assertFigure(result['operatingMargin'], 0.0865, '2026-03-31', 'year')
        self.assertFigure(result['returnOnEquity'], 0.3231, '2026-03-31', 'year')

    def test_growth_over_one_and_three_years(self):
        result = run(recorded())
        self.assertFigure(result['netIncomeGrowth1y'], 0.5202, '2026-03-31', 'year')
        self.assertFigure(result['netIncomeGrowth3y'], 0.1600, '2026-03-31', 'year')

    def test_the_same_end_date_twice_takes_the_year(self):
        series = recorded()
        series['trailingOperatingRevenue'] = points(('2026-03-31', 866.0 * BN))
        series['quarterlyOperatingRevenue'] = points(
            ('2025-06-30', 216.0 * BN), ('2025-09-30', 216.0 * BN), ('2025-12-31', 217.0 * BN), ('2026-03-31', 217.0 * BN)
        )
        series['trailingNetIncome'] = points(('2026-03-31', 49.0 * BN))
        result = run(series)
        self.assertEqual(result['revenue']['period'], 'year')
        self.assertEqual(result['revenue']['value'], 873_050_000_000)
        self.assertEqual(result['netIncome'], {'value': 50_730_000_000, 'periodEnd': '2026-03-31', 'period': 'year'})

    def test_two_quarters_are_too_few_to_check_revenue(self):
        series = recorded()
        series['trailingOperatingRevenue'] = points(('2026-09-30', 411.24 * BN))
        series['quarterlyOperatingRevenue'] = points(('2026-06-30', 207.87 * BN), ('2026-09-30', 203.37 * BN))
        self.assertEqual(run(series)['revenue']['period'], 'year')

    def test_four_quarters_that_match_give_the_newer_revenue(self):
        series = recorded()
        series['trailingOperatingRevenue'] = points(('2026-09-30', 866.46 * BN))
        result = run(series)
        self.assertEqual(
            result['revenue'], {'value': 866_460_000_000, 'periodEnd': '2026-09-30', 'period': 'fourQuarters'}
        )

    def test_four_quarters_with_a_gap_are_not_four_quarters_in_a_row(self):
        series = recorded()
        series['trailingOperatingRevenue'] = points(('2026-09-30', 866.46 * BN))
        series['quarterlyOperatingRevenue'] = points(
            ('2025-09-30', 249.15 * BN), ('2026-03-31', 206.07 * BN), ('2026-06-30', 207.87 * BN), ('2026-09-30', 203.37 * BN)
        )
        self.assertEqual(run(series)['revenue']['period'], 'year')


class DollarTest(FigureCase):
    def dollar_series(self):
        usd = {'currency': 'USD'}
        return {
            'trailingNetIncome': points(('2026-09-30', 3_303 * M), **usd),
            'trailingOperatingRevenue': points(('2026-09-30', 20_367 * M), **usd),
            'quarterlyOperatingRevenue': points(
                ('2025-12-31', 5_099 * M), ('2026-03-31', 5_040 * M), ('2026-06-30', 5_082 * M), ('2026-09-30', 5_145 * M),
                **usd,
            ),
            'annualOperatingRevenue': points(
                ('2023-03-31', 18_212 * M), ('2024-03-31', 18_562 * M), ('2025-03-31', 19_277 * M), ('2026-03-31', 20_158 * M),
                **usd,
            ),
            'annualOperatingIncome': points(('2026-03-31', 4_089 * M), **usd),
            'quarterlyOrdinarySharesNumber': points(('2026-09-30', 4_150_000_000)),
        }

    def test_amounts_are_converted_to_rupees(self):
        result, reported = figures(self.dollar_series(), 1600.0, [], 92.849, TODAY)
        self.assertEqual(reported, 'USD')
        self.assertEqual(
            result['netIncome'], {'value': 306_680_247_000, 'periodEnd': '2026-09-30', 'period': 'fourQuarters'}
        )
        self.assertEqual(
            result['revenue'], {'value': 1_891_055_583_000, 'periodEnd': '2026-09-30', 'period': 'fourQuarters'}
        )

    def test_growth_and_margins_are_in_the_original_currency(self):
        for rate in (92.849, 50.0):
            result, _ = figures(self.dollar_series(), 1600.0, [], rate, TODAY)
            self.assertFigure(result['revenueGrowth1y'], 0.0457, '2026-03-31', 'year')
            self.assertFigure(result['revenueGrowth3y'], 0.0344, '2026-03-31', 'year')
            self.assertFigure(result['operatingMargin'], 0.2028, '2026-03-31', 'year')

    def test_dollars_without_a_rate_cannot_be_turned_into_rupees(self):
        with self.assertRaises(NoRate):
            figures(self.dollar_series(), 1600.0, [], None, TODAY)

    def test_rupees_need_no_rate(self):
        _, reported = figures(recorded(), 3000.0, [], None, TODAY)
        self.assertEqual(reported, 'INR')


class SharesTest(FigureCase):
    def series(self):
        return {'quarterlyOrdinarySharesNumber': points(('2026-09-30', 29_496_100))}

    def test_a_split_after_the_report_rescales_the_shares(self):
        result = run(self.series(), close=100.0, splits=[('2026-12-23', 5.0)])
        self.assertEqual(result['shares'], {'value': 147_480_500, 'periodEnd': '2026-09-30', 'period': 'date'})
        self.assertEqual(result['marketValue']['value'], 14_748_050_000)

    def test_a_split_before_the_report_is_already_counted(self):
        result = run(self.series(), close=100.0, splits=[('2026-09-01', 5.0)])
        self.assertEqual(result['shares']['value'], 29_496_100)

    def test_the_newest_of_quarterly_and_annual(self):
        series = {
            'quarterlyOrdinarySharesNumber': points(('2026-03-31', 10)),
            'annualOrdinarySharesNumber': points(('2026-06-30', 12)),
        }
        self.assertEqual(run(series)['shares'], {'value': 12, 'periodEnd': '2026-06-30', 'period': 'date'})


class MissingTest(FigureCase):
    def test_a_loss_keeps_its_value_but_has_no_price_to_earnings(self):
        series = recorded()
        series['trailingNetIncome'] = points(('2026-09-30', -5 * BN))
        result = run(series)
        self.assertEqual(result['netIncome']['value'], -5 * BN)
        self.assertEqual(result['priceToEarnings'], NO_PROFIT)

    def test_negative_equity(self):
        series = recorded()
        series['annualStockholdersEquity'] = points(('2026-03-31', -2 * BN))
        series['quarterlyStockholdersEquity'] = points(('2026-09-30', -2 * BN))
        result = run(series)
        self.assertEqual(result['equity']['value'], -2 * BN)
        for key in ('debtToEquity', 'returnOnEquity', 'priceToBook'):
            self.assertEqual(result[key], NEGATIVE_EQUITY, key)

    def test_negative_free_cash_flow(self):
        result = run(recorded())
        self.assertEqual(
            result['freeCashFlow'], {'value': -100_820_000_000, 'periodEnd': '2026-09-30', 'period': 'fourQuarters'}
        )
        self.assertEqual(result['priceToFreeCashFlow'], NOT_AVAILABLE)

    def test_growth_from_a_loss(self):
        series = recorded()
        series['annualNetIncome'] = points(
            ('2023-03-31', -1 * BN), ('2024-03-31', 2 * BN), ('2025-03-31', -1 * BN), ('2026-03-31', 3 * BN)
        )
        result = run(series)
        self.assertEqual(result['netIncomeGrowth1y'], NOT_AVAILABLE)
        self.assertEqual(result['netIncomeGrowth3y'], NOT_AVAILABLE)

    def test_three_year_growth_into_a_loss(self):
        series = recorded()
        series['annualNetIncome'] = points(('2023-03-31', 2 * BN), ('2025-03-31', 1 * BN), ('2026-03-31', -1 * BN))
        self.assertEqual(run(series)['netIncomeGrowth3y'], NO_PROFIT)

    def test_growth_needs_years_that_far_apart(self):
        series = recorded()
        series['annualNetIncome'] = points(('2024-12-31', 30 * BN), ('2026-03-31', 50 * BN))
        result = run(series)
        self.assertEqual(result['netIncomeGrowth1y'], NOT_AVAILABLE)
        self.assertEqual(result['netIncomeGrowth3y'], NOT_AVAILABLE)

    def test_no_debt(self):
        series = recorded()
        series['quarterlyTotalDebt'] = points(('2026-09-30', 0.0))
        result = run(series)
        self.assertEqual(result['debtToEquity'], {'value': 0, 'periodEnd': '2026-09-30', 'period': 'date'})
        self.assertEqual(result['cashFlowToDebt'], NOT_AVAILABLE)

    def test_too_old(self):
        old = {'annualNetIncome': points(('2025-09-25', 1 * BN))}
        self.assertEqual(run(old)['netIncome'], NOT_AVAILABLE)
        kept = {'annualNetIncome': points(('2025-09-26', 1 * BN))}
        self.assertEqual(run(kept)['netIncome'], {'value': 1 * BN, 'periodEnd': '2025-09-26', 'period': 'year'})

    def test_nothing_at_all(self):
        result = run({})
        self.assertEqual(list(result), list(FIGURE_KEYS))
        self.assertTrue(all(figure == NOT_AVAILABLE for figure in result.values()))


class RecordedTest(FigureCase):
    def answer(self):
        return json.loads((FIXTURES / 'fundamentals_alfa.json').read_bytes())

    def test_a_null_in_a_list_and_a_missing_type_are_skipped(self):
        answer = self.answer()
        results = answer['timeseries']['result']
        revenue = next(item for item in results if item['meta']['type'][0] == 'annualOperatingRevenue')
        revenue['annualOperatingRevenue'].insert(0, None)
        answer['timeseries']['result'] = [item for item in results if item['meta']['type'][0] != 'annualGrossProfit']

        series = parse_series(json.dumps(answer).encode())
        self.assertNotIn('annualGrossProfit', series)
        self.assertEqual(series['annualOperatingRevenue'][-1], Point('2026-03-31', 873_050_000_000.0, 'INR'))
        dates = [p.date for p in series['annualOperatingRevenue']]
        self.assertEqual(dates, sorted(dates))

        result, reported = figures(series, 3000.0, [], None, TODAY)
        self.assertEqual(list(result), list(FIGURE_KEYS))
        self.assertEqual(reported, 'INR')
        self.assertEqual(result['grossMargin'], NOT_AVAILABLE)
        self.assertEqual(result['revenue'], {'value': 873_050_000_000, 'periodEnd': '2026-03-31', 'period': 'year'})
        self.assertEqual(result['netIncome']['period'], 'fourQuarters')

    def test_every_figure_has_a_value_or_a_reason(self):
        result = run(parse_series((FIXTURES / 'fundamentals_alfa.json').read_bytes()))
        for key, figure in result.items():
            if 'missing' in figure:
                self.assertIn(figure['missing'], ('notAvailable', 'noProfit', 'negativeEquity'), key)
            else:
                self.assertIn(figure['period'], ('fourQuarters', 'year', 'date'), key)
                self.assertIsInstance(figure['value'], (int, float), key)

    def test_answers_without_figures(self):
        for body in (b'<!DOCTYPE html><html>Too Many Requests</html>', b'{"timeseries": {"result": null, "error": "x"}}', b'{}'):
            with self.assertRaises(CompanyError):
                parse_series(body)



class DueTest(unittest.TestCase):
    def test_due(self):
        self.assertTrue(due(None, '2027-01-15'))
        # Fridays, unless the file is from that day.
        self.assertTrue(due('2027-01-08', '2027-01-15'))
        self.assertFalse(due('2027-01-15', '2027-01-15'))
        # Other days only when the file is 8 days old, as after a Friday holiday.
        self.assertFalse(due('2027-01-08', '2027-01-14'))
        self.assertFalse(due('2027-01-11', '2027-01-18'))
        self.assertTrue(due('2027-01-08', '2027-01-18'))


SIGNAL = '2027-01-15'
NOW = datetime(2027, 1, 15, 15, 0, tzinfo=timezone.utc)
STOCKS = (
    ('ALFA', 'Capital Goods', 3000.0),
    ('BETA', 'Capital Goods', 250.0),
    ('GAMA', 'Information Technology', 1600.0),  # reports in dollars
    ('NEWFIN', 'Financial Services', 80.0),  # not in financials.csv yet
)


def answer(points: dict, currency: str = 'INR') -> bytes:
    """An answer in Yahoo's form, for invented figures."""
    result = [
        {
            'meta': {'type': [key]},
            key: [
                {'asOfDate': day, 'periodType': '12M', 'currencyCode': currency, 'reportedValue': {'raw': value}}
                for day, value in values
            ],
        }
        for key, values in points.items()
    ]
    return json.dumps({'timeseries': {'result': result, 'error': None}}).encode()


SMALL = {
    'annualOperatingRevenue': [('2025-03-31', 40 * BN), ('2026-03-31', 50 * BN)],
    'annualNetIncome': [('2025-03-31', 4 * BN), ('2026-03-31', 5 * BN)],
    'quarterlyStockholdersEquity': [('2026-09-30', 30 * BN)],
    'quarterlyOrdinarySharesNumber': [('2026-09-30', 100_000_000)],
}


class FakeYahoo:
    def __init__(self, fail=(), rate=92.849):
        self.fail, self.rate, self.calls = set(fail), rate, []
        self.bodies = {
            'ALFA': (FIXTURES / 'fundamentals_alfa.json').read_bytes(),
            'BETA': answer(SMALL),
            'GAMA': answer({**SMALL, 'quarterlyOrdinarySharesNumber': [('2026-09-30', 4_000_000_000)]}, 'USD'),
            'NEWFIN': answer(SMALL),
        }

    def __call__(self, url: str) -> bytes:
        self.calls.append(url)
        if '/v8/finance/chart/' in url:
            if self.rate is None:
                raise SourceError(500)
            # A rate has no volume, so its prices must differ to count as trading.
            return chart([Bar(SIGNAL, self.rate, self.rate + 0.1, self.rate - 0.1, self.rate, 0)])
        symbol = urllib.parse.unquote(url.split('/timeseries/')[1].split('.NS?')[0])
        if symbol in self.fail:
            raise SourceError(500)
        return self.bodies[symbol]


class WeeklyRunTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.raw = Path(folder.name)
        latest = {
            'markets': {'NSE': {'signalDate': SIGNAL}},
            'rows': [{'symbol': s, 'industry': i, 'close': c} for s, i, c in STOCKS],
        }
        (self.raw / 'latest.json').write_text(json.dumps(latest))
        prices = {'rows': [{'symbol': s, 'splits': []} for s, _, _ in STOCKS]}
        (self.raw / 'prices.json').write_text(json.dumps(prices))

    def previous(self, as_of='2027-01-08'):
        """An earlier file in which every revenue is 1 rupee."""
        rows = []
        for symbol, _, _ in STOCKS:
            values = {key: {'missing': 'notAvailable'} for key in FIGURE_KEYS}
            values['revenue'] = {'value': 1, 'periodEnd': '2026-03-31', 'period': 'year'}
            rows.append(
                {'symbol': symbol, 'exchange': 'NSE', 'group': 'Capital Goods', 'kind': 'company',
                 'reportedIn': 'USD' if symbol == 'GAMA' else 'INR', 'figures': values, 'grades': {}}
            )
        (self.raw / 'companies.json').write_text(json.dumps({'asOf': as_of, 'rows': rows}))
        return (self.raw / 'companies.json').read_bytes()

    def run_with(self, web, **options):
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = run_companies(self.raw, NOW, web, **options)
        return code, out.getvalue(), err.getvalue()

    def written(self):
        return {row['symbol']: row for row in json.loads((self.raw / 'companies.json').read_text())['rows']}

    def test_a_first_file(self):
        code, out, _ = self.run_with(FakeYahoo())
        self.assertEqual(code, 0)
        data = json.loads((self.raw / 'companies.json').read_text())
        self.assertEqual(data['asOf'], SIGNAL)
        self.assertEqual([row['symbol'] for row in data['rows']], ['ALFA', 'BETA', 'GAMA', 'NEWFIN'])
        rows = self.written()
        self.assertEqual(rows['ALFA']['figures']['revenue']['value'], 873_050_000_000)
        self.assertEqual(list(rows['ALFA']['figures']), list(FIGURE_KEYS))
        self.assertEqual(rows['GAMA']['reportedIn'], 'USD')
        self.assertEqual(rows['GAMA']['figures']['revenue']['value'], round(50 * BN * 92.849))
        self.assertEqual((rows['NEWFIN']['group'], rows['NEWFIN']['kind'], rows['NEWFIN']['grades']),
                         ('Financial companies', 'company', {}))
        self.assertEqual(rows['ALFA']['group'], 'Capital Goods')
        self.assertEqual(out, f'companies {SIGNAL}: 4 read, 0 kept, 1 not in financials.csv\n')

    def test_not_due_asks_nothing_and_changes_nothing(self):
        before = self.previous(as_of=SIGNAL)
        web = FakeYahoo()
        code, out, _ = self.run_with(web)
        self.assertEqual(code, 0)
        self.assertEqual(web.calls, [])
        self.assertEqual((self.raw / 'companies.json').read_bytes(), before)
        self.assertEqual(out, f'companies {SIGNAL}: not due\n')

    def test_force_reads_even_when_not_due(self):
        self.previous(as_of=SIGNAL)
        code, _, _ = self.run_with(FakeYahoo(), force=True)
        self.assertEqual(code, 0)
        self.assertEqual(self.written()['ALFA']['figures']['revenue']['value'], 873_050_000_000)

    def test_a_company_that_fails_keeps_its_row(self):
        self.previous()
        code, _, _ = self.run_with(FakeYahoo(fail={'BETA'}))
        self.assertEqual(code, 0)
        rows = self.written()
        self.assertEqual(rows['BETA']['figures']['revenue']['value'], 1)
        self.assertEqual(rows['ALFA']['figures']['revenue']['value'], 873_050_000_000)

    def test_more_than_30_percent_failing_changes_nothing(self):
        before = self.previous()
        code, out, err = self.run_with(FakeYahoo(fail={'ALFA', 'BETA'}))
        self.assertEqual(code, 1)
        self.assertEqual((self.raw / 'companies.json').read_bytes(), before)
        self.assertEqual(out, '')
        self.assertIn('2 of 4', err)
        self.assertNotIn('ALFA', err)

    def test_without_the_dollar_rate_dollar_reporters_keep_their_row(self):
        self.previous()
        code, out, _ = self.run_with(FakeYahoo(rate=None))
        self.assertEqual(code, 0)
        rows = self.written()
        self.assertEqual(rows['GAMA']['figures']['revenue']['value'], 1)
        self.assertEqual(rows['GAMA']['reportedIn'], 'USD')
        self.assertEqual(rows['BETA']['figures']['revenue']['value'], 50 * BN)
        # Counts only: no symbol and no figure.
        self.assertEqual(out, f'companies {SIGNAL}: 3 read, 1 kept, 1 not in financials.csv\n')

    def test_an_answer_without_any_figure_is_a_failure(self):
        self.previous()
        web = FakeYahoo()
        web.bodies['BETA'] = answer({})
        self.run_with(web)
        self.assertEqual(self.written()['BETA']['figures']['revenue']['value'], 1)

    def test_a_split_from_prices_rescales_the_shares(self):
        prices = {'rows': [{'symbol': s, 'splits': [{'date': '2026-12-23', 'ratio': 5}] if s == 'BETA' else []}
                           for s, _, _ in STOCKS]}
        (self.raw / 'prices.json').write_text(json.dumps(prices))
        self.run_with(FakeYahoo())
        self.assertEqual(self.written()['BETA']['figures']['shares']['value'], 500_000_000)

    def test_show_prints_in_crore_and_writes_nothing(self):
        code, out, _ = self.run_with(FakeYahoo(), show=['ALFA'])
        self.assertEqual(code, 0)
        self.assertFalse((self.raw / 'companies.json').exists())
        self.assertIn('87,305.00 crore', out)
        self.assertIn('year to 2026-03-31', out)


if __name__ == '__main__':
    unittest.main()
