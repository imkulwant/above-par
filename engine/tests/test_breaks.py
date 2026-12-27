import json
import tempfile
import unittest
from collections import Counter
from pathlib import Path

from swing.calendar import Calendar
from swing.prices import BREAK, BREAKS, after_cut, load_breaks, open_gaps, price_breaks
from swing.types import Bar


def b(d, o, c):
    return Bar(d, o, max(o, c), min(o, c), c, 10)


class BreaksTest(unittest.TestCase):
    def test_the_file(self):
        kinds = Counter(kind for rows in load_breaks().values() for _, kind in rows)
        self.assertEqual(kinds, {'cut': 16, 'real': 15})

    def test_every_break_is_on_a_session_and_sorted(self):
        cal = Calendar.load()
        rows = json.loads(BREAKS.read_text())
        self.assertEqual(rows, sorted(rows, key=lambda r: (r['symbol'], r['date'])))
        for row in rows:
            self.assertTrue(cal.is_session(row['date']), row['date'])
            self.assertTrue(row['source'].startswith('https://nsearchives.nseindia.com/'), row['symbol'])

    def test_gaps(self):
        self.assertEqual(BREAK, 0.20)
        bars = [b('d1', 100, 100), b('d2', 80, 100), b('d3', 79.9, 80), b('d4', 96.1, 96)]
        self.assertEqual(open_gaps(bars), ['d3', 'd4'])  # exactly 20% is not a break
        known = {'ALFA': [('d3', 'cut')]}
        self.assertEqual(price_breaks('ALFA', bars, known), [('d3', 'cut'), ('d4', None)])
        self.assertEqual([x.date for x in after_cut('ALFA', bars, known)], ['d3', 'd4'])
        self.assertEqual(after_cut('BETA', bars, known), bars)

    def test_the_last_cut_counts(self):
        bars = [b(f'd{i}', 100, 100) for i in range(1, 6)]
        known = {'ALFA': [('d2', 'cut'), ('d3', 'real'), ('d4', 'cut')]}
        self.assertEqual([x.date for x in after_cut('ALFA', bars, known)], ['d4', 'd5'])


class LoadBreaksTest(unittest.TestCase):
    def load_with(self, rows):
        path = Path(tempfile.mkdtemp()) / 'breaks.json'
        path.write_text(json.dumps(rows))
        return load_breaks(path)

    def row(self, kind='cut', date='2026-01-05'):
        return {'symbol': 'ALFA', 'date': date, 'kind': kind, 'why': 'test', 'source': 'test'}

    def test_an_unknown_kind_is_refused(self):
        with self.assertRaises(ValueError):
            self.load_with([self.row(kind='maybe')])

    def test_a_row_twice_is_refused(self):
        with self.assertRaises(ValueError):
            self.load_with([self.row(), self.row(kind='real')])
