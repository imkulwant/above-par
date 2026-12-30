import csv
import unittest
from collections import Counter
from pathlib import Path

from swing.companies import FIGURE_KEYS
from swing.rating import (
    FINANCIAL,
    fifths,
    group_of,
    merge_small,
    rank_figure,
    ranks,
    rate,
)

ROOT = Path(__file__).parent
GRADES = 'ABCDE'


def figure(value):
    return value if isinstance(value, dict) else {'value': value, 'periodEnd': '2026-09-30', 'period': 'year'}


def row(symbol, group='Capital Goods', kind='company', **values):
    figures = {key: {'missing': 'notAvailable'} for key in FIGURE_KEYS}
    figures.update({key: figure(value) for key, value in values.items()})
    return {'symbol': symbol, 'group': group, 'kind': kind, 'figures': figures}


def lender(symbol, **values):
    return row(symbol, 'Lenders', 'lender', **values)


def insurer(symbol, **values):
    return row(symbol, 'Insurers', 'insurer', **values)


class GroupTest(unittest.TestCase):
    FINANCIALS = {'BANK': 'lender', 'LIFE': 'insurer', 'XCHG': 'other'}

    def test_small_industries_are_joined(self):
        for industry, group in (
            ('Construction', 'Construction and property'),
            ('Construction Materials', 'Construction and property'),
            ('Realty', 'Construction and property'),
            ('Consumer Durables', 'Consumer goods'),
            ('Textiles', 'Consumer goods'),
            ('Services', 'Services, telecom and media'),
            ('Telecommunication', 'Services, telecom and media'),
            ('Media Entertainment & Publication', 'Services, telecom and media'),
            ('Diversified', 'Services, telecom and media'),
            ('Capital Goods', 'Capital Goods'),
            ('Consumer Services', 'Consumer Services'),
        ):
            self.assertEqual(group_of('ALFA', industry, self.FINANCIALS), (group, 'company'), industry)

    def test_financial_companies(self):
        self.assertEqual(group_of('BANK', 'Financial Services', self.FINANCIALS), ('Lenders', 'lender'))
        self.assertEqual(group_of('LIFE', 'Financial Services', self.FINANCIALS), ('Insurers', 'insurer'))
        self.assertEqual(
            group_of('XCHG', 'Financial Services', self.FINANCIALS), ('Other financial companies', 'company')
        )

    def test_a_financial_company_missing_from_the_file(self):
        self.assertIsNone(group_of('NEWFIN', 'Financial Services', self.FINANCIALS))

    def test_every_group_of_the_recorded_list_has_15(self):
        with (ROOT.parent / 'data' / 'financials.csv').open(newline='') as file:
            financials = {r['symbol']: r['kind'] for r in csv.DictReader(file)}
        with (ROOT / 'fixtures' / 'ind_nifty500list.csv').open(newline='', encoding='utf-8-sig') as file:
            stocks = [r for r in csv.DictReader(file) if r['Series'] == 'EQ']
        rows = []
        for stock in stocks:
            group, kind = group_of(stock['Symbol'], stock['Industry'], financials)
            rows.append(row(stock['Symbol'], group, kind))
        counts = Counter(r['group'] for r in merge_small(rows))
        self.assertEqual(min(counts.values()), 10)  # the insurers, compared with all 98
        self.assertEqual(counts[FINANCIAL], 10)
        self.assertEqual(sorted(group for group, count in counts.items() if count < 15), [FINANCIAL])


class RankTest(unittest.TestCase):
    def test_ranks(self):
        values = {'A': 10, 'B': 20, 'C': 20, 'D': 30, 'E': 40}
        self.assertEqual(ranks(values, higher_is_better=False), {'A': 100, 'B': 62.5, 'C': 62.5, 'D': 25, 'E': 0})
        self.assertEqual(ranks(values, higher_is_better=True), {'A': 0, 'B': 37.5, 'C': 37.5, 'D': 75, 'E': 100})

    def test_fifths(self):
        scores = [90, 80, 80, 70, 60, 50, 40, 30, 20, 10, 5, 4, 3, 2, 1]
        grades = fifths({f'S{i:02}': score for i, score in enumerate(scores)})
        self.assertEqual(''.join(grades[f'S{i:02}'] for i in range(len(scores))), 'AAABBBCCCDDDEEE')

    def test_four_scores_get_no_grades(self):
        self.assertEqual(fifths({'A': 4, 'B': 3, 'C': 2, 'D': 1}), {})

    def test_a_loss_ranks_last_on_price_to_earnings(self):
        rows = [row(s, priceToEarnings=pe) for s, pe in (('A', 10), ('B', 20), ('C', 30), ('D', 400))]
        rows.append(row('LOSS', priceToEarnings={'missing': 'noProfit'}))
        result = rank_figure(rows, 'priceToEarnings')
        self.assertEqual(result['LOSS'], 0)
        self.assertEqual(result['D'], 25)

    def test_a_negative_free_cash_flow_ranks_last_on_price_to_free_cash_flow(self):
        rows = [row(s, priceToFreeCashFlow=p, freeCashFlow=1) for s, p in (('A', 10), ('B', 20), ('C', 400))]
        rows.append(row('BURN', freeCashFlow=-5))
        rows.append(row('NONE'))
        result = rank_figure(rows, 'priceToFreeCashFlow')
        self.assertEqual(result['BURN'], 0)
        self.assertEqual(result['C'], 100 / 3)
        self.assertNotIn('NONE', result)

    def test_negative_equity(self):
        negative = {'missing': 'negativeEquity'}
        rows = [
            row(s, debtToEquity=d, returnOnEquity=0.1, priceToBook=2) for s, d in (('A', 0.5), ('B', 1.0), ('C', 9.0))
        ]
        rows.append(row('NEG', debtToEquity=negative, returnOnEquity=negative, priceToBook=negative))
        self.assertEqual(rank_figure(rows, 'debtToEquity')['NEG'], 0)
        self.assertNotIn('NEG', rank_figure(rows, 'returnOnEquity'))
        self.assertNotIn('NEG', rank_figure(rows, 'priceToBook'))

    def test_no_debt_gets_100_for_cash_flow_against_debt(self):
        rows = [row(s, cashFlowToDebt=c, debt=100) for s, c in (('A', 0.2), ('B', 5.0), ('C', -1.0))]
        rows.append(row('FREE', debt=0))
        result = rank_figure(rows, 'cashFlowToDebt')
        self.assertEqual(result['FREE'], 100)
        self.assertEqual(result['B'], 200 / 3)


class RateTest(unittest.TestCase):
    def test_a_grade_needs_two_figures(self):
        one = [row(f'S{i}', priceToEarnings=10 + i) for i in range(5)]
        self.assertNotIn('price', rate(one)['S0'])
        two = [row(f'S{i}', priceToEarnings=10 + i, priceToSales=1 + i) for i in range(5)]
        self.assertEqual([rate(two)[f'S{i}']['price'] for i in range(5)], list(GRADES))

    def test_lower_prices_and_higher_growth_are_better(self):
        rows = [
            row(f'S{i}', priceToEarnings=10 + i, priceToSales=1 + i, revenueGrowth1y=0.5 - i / 10, netIncomeGrowth1y=0.5 - i / 10)
            for i in range(5)
        ]
        grades = rate(rows)
        self.assertEqual([grades[f'S{i}']['price'] for i in range(5)], list(GRADES))
        self.assertEqual([grades[f'S{i}']['growth'] for i in range(5)], list(GRADES))

    def test_a_lender_gets_health_from_equity_against_assets_alone(self):
        rows = [lender(f'L{i:02}', equityToAssets=0.2 - i / 100) for i in range(15)]
        grades = rate(rows)
        self.assertEqual(grades['L00']['health'], 'A')
        self.assertEqual(grades['L14']['health'], 'E')

    def test_an_insurer_never_gets_health_but_can_get_overall(self):
        full = dict(
            priceToEarnings=20, priceToBook=3, netIncomeGrowth1y=0.1, equityGrowth1y=0.1,
            returnOnEquity=0.15, returnOnAssets=0.02, debtToEquity=0.5, cashFlowToDebt=0.4, equityToAssets=0.1,
        )
        rows = [lender(f'L{i:02}', **full) for i in range(15)]
        rows += [insurer(f'I{i}', **{**full, 'returnOnEquity': 0.1 + i / 100}) for i in range(10)]
        grades = rate(rows)
        self.assertNotIn('health', grades['I0'])
        self.assertEqual(set(grades['I0']), {'price', 'growth', 'profitability', 'overall'})
        self.assertIn('health', grades['L00'])

    def test_overall_needs_three_grades(self):
        two = [row(f'S{i}', priceToEarnings=10 + i, priceToSales=1 + i, operatingMargin=0.1, netMargin=0.1) for i in range(5)]
        self.assertEqual(set(rate(two)['S0']), {'price', 'profitability'})
        three = [
            row(f'S{i}', priceToEarnings=10 + i, priceToSales=1 + i, operatingMargin=0.3 - i / 20,
                netMargin=0.2 - i / 20, debtToEquity=0.1 + i, cashFlowToDebt=1 - i / 10)
            for i in range(5)
        ]
        grades = rate(three)
        self.assertEqual([grades[f'S{i}']['overall'] for i in range(5)], list(GRADES))

    def test_lenders_under_15_are_compared_with_all_financial_companies(self):
        def rows(lenders):
            # The lenders are all alike; the other financial companies are cheaper.
            same = [lender(f'L{i:02}', priceToEarnings=20, priceToBook=3) for i in range(lenders)]
            cheaper = [
                row(f'O{i:02}', 'Other financial companies', priceToEarnings=5, priceToSales=1, priceToBook=1)
                for i in range(20)
            ]
            return same + cheaper

        merged = merge_small(rows(14))
        self.assertEqual({r['group'] for r in merged if r['symbol'].startswith('L')}, {FINANCIAL})
        self.assertNotEqual(rate(rows(14))['L00']['price'], 'A')
        self.assertEqual({r['group'] for r in merge_small(rows(15)) if r['symbol'].startswith('L')}, {'Lenders'})
        self.assertEqual(rate(rows(15))['L00']['price'], 'A')

    def test_a_financial_company_missing_from_the_file_gets_no_grades(self):
        rows = [row(f'S{i}', priceToEarnings=10 + i, priceToSales=1 + i) for i in range(5)]
        rows.append(row('NEWFIN', None, 'company', priceToEarnings=1, priceToSales=1))
        grades = rate(rows)
        self.assertEqual(grades['NEWFIN'], {})
        self.assertEqual(grades['S0']['price'], 'A')


if __name__ == '__main__':
    unittest.main()
