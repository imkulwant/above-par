import unittest
from pathlib import Path

from swing.calendar import Calendar
from swing.types import Bar
from swing.universe import (
    BANDS_URL,
    INDEX_URL,
    KEEP_SESSIONS,
    MIN_SESSIONS,
    Stock,
    UniverseError,
    old_enough,
    parse_bands,
    parse_index,
    still_kept,
)

FIXTURES = Path(__file__).parent / 'fixtures'
HEADER = 'Company Name,Industry,Symbol,Series,ISIN Code\n'


class IndexTest(unittest.TestCase):
    def test_the_recorded_list(self):
        stocks = parse_index((FIXTURES / 'ind_nifty500list.csv').read_bytes())
        self.assertEqual(len(stocks), 496)  # the EQ rows on 26 Dec 2026, of 500
        self.assertEqual(stocks, sorted(stocks, key=lambda s: s.symbol))
        self.assertEqual(len({s.industry for s in stocks}), 20)

    def test_series_eq_only(self):
        body = (
            HEADER
            + '"Alfa Industries, Ltd.",Capital Goods,ALFA,EQ,INE000A01011\n'
            + 'Beta Foods Ltd.,Fast Moving Consumer Goods,BETA,BE,INE000B01012\n'
        ).encode()
        self.assertEqual(parse_index(body, at_least=1), [Stock('ALFA', 'Alfa Industries, Ltd.', 'Capital Goods')])

    def test_a_broken_download_never_empties_the_list(self):
        few = (HEADER + 'Alfa Ltd.,Capital Goods,ALFA,EQ,INE000A01011\n').encode()
        for body, at_least in (
            (few, 400),  # fewer than 400 EQ rows
            (b'<!DOCTYPE html><html>Access Denied</html>', 1),
            (b'Name,Sector,Ticker\nAlfa Ltd.,Capital Goods,ALFA\n', 1),
        ):
            with self.assertRaises(UniverseError):
                parse_index(body, at_least=at_least)

    def test_addresses(self):
        self.assertEqual(INDEX_URL, 'https://www.niftyindices.com/IndexConstituent/ind_nifty500list.csv')
        self.assertEqual(BANDS_URL, 'https://nsearchives.nseindia.com/content/equities/sec_list.csv')


class BandsTest(unittest.TestCase):
    def test_bands(self):
        body = (
            'Symbol,Series,Security Name,Band,Remarks\n'
            'ALFA,EQ,ALFA INDUSTRIES LIMITED,20,"-"\n'
            'BETA,EQ,BETA FOODS LIMITED,5,"-"\n'
            'GAMA,EQ,GAMA METALS LIMITED,No Band,"-"\n'
            'DELTA,BE,DELTA LIMITED,2,"-"\n'
        ).encode()
        self.assertEqual(parse_bands(body), {'ALFA': 20.0, 'BETA': 5.0, 'GAMA': None})

    def test_another_answer_is_refused(self):
        with self.assertRaises(UniverseError):
            parse_bands(b'<html>Access Denied</html>')


class AgeTest(unittest.TestCase):
    def test_old_enough(self):
        self.assertEqual(MIN_SESSIONS, 200)
        bars = [Bar(f'd{i}', 1, 1, 1, 1, 1) for i in range(200)]
        self.assertFalse(old_enough(bars[:199]))
        self.assertTrue(old_enough(bars))

    def test_still_kept(self):
        self.assertEqual(KEEP_SESSIONS, 65)
        cal = Calendar.load()
        self.assertTrue(still_kept('2026-12-24', '2027-04-01', cal))  # the 65th session
        self.assertFalse(still_kept('2026-12-24', '2027-04-02', cal))
