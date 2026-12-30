import csv
import unittest
from pathlib import Path

ROOT = Path(__file__).parent
FINANCIALS = ROOT.parent / 'data' / 'financials.csv'
NSE_LIST = ROOT / 'fixtures' / 'ind_nifty500list.csv'
KINDS = {'lender', 'insurer', 'other'}


def financial_symbols() -> set[str]:
    with NSE_LIST.open(newline='', encoding='utf-8-sig') as file:
        return {
            row['Symbol'].strip()
            for row in csv.DictReader(file)
            if row['Series'].strip() == 'EQ' and row['Industry'].strip() == 'Financial Services'
        }


class FinancialsTest(unittest.TestCase):
    """The hand-made split of the financial companies into lenders, insurers
    and others. Neither NSE's list nor Yahoo's figures separate them."""

    def setUp(self):
        self.assertTrue(FINANCIALS.exists(), f'{FINANCIALS} is missing')
        with FINANCIALS.open(newline='', encoding='utf-8') as file:
            reader = csv.DictReader(file)
            self.assertEqual(reader.fieldnames, ['symbol', 'kind'])
            self.rows = list(reader)

    def test_every_financial_company_once_and_nothing_else(self):
        symbols = [row['symbol'] for row in self.rows]
        expected = financial_symbols()
        missing = sorted(expected - set(symbols))
        extra = sorted(set(symbols) - expected)
        repeated = sorted({s for s in symbols if symbols.count(s) > 1})
        self.assertEqual(missing, [], f'{len(missing)} symbols missing: {" ".join(missing)}')
        self.assertEqual(extra, [], f'not financial companies: {" ".join(extra)}')
        self.assertEqual(repeated, [], f'listed more than once: {" ".join(repeated)}')

    def test_sorted_by_symbol(self):
        symbols = [row['symbol'] for row in self.rows]
        self.assertEqual(symbols, sorted(symbols))

    def test_every_kind_is_known(self):
        wrong = sorted(row['symbol'] for row in self.rows if row['kind'] not in KINDS)
        self.assertEqual(wrong, [], f'unknown kind for {" ".join(wrong)}')


if __name__ == '__main__':
    unittest.main()
