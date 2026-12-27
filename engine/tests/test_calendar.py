import json
import tempfile
import unittest
from datetime import datetime
from pathlib import Path

from swing.calendar import HOLIDAYS, Calendar

cal = Calendar.load()


class CalendarTest(unittest.TestCase):
    def test_sessions_per_year(self):
        counts = {y: len(cal.between(f'{y}-01-01', f'{y}-12-31')) for y in range(2017, 2028)}
        self.assertEqual(
            counts,
            {2017: 247, 2018: 245, 2019: 244, 2020: 251, 2021: 247, 2022: 247, 2023: 245,
             2024: 246, 2025: 248, 2026: 246, 2027: 251},
        )

    def test_nth_session(self):
        self.assertEqual(
            [cal.after('2026-12-24', n) for n in (1, 5, 10, 20, 40, 60)],
            ['2026-12-28', '2027-01-01', '2027-01-08', '2027-01-22', '2027-02-22', '2027-03-24'],
        )
        self.assertEqual(
            [cal.after('2027-01-11', n) for n in (1, 5, 10, 20, 40, 60)],
            ['2027-01-12', '2027-01-18', '2027-01-25', '2027-02-09', '2027-03-09', '2027-04-09'],
        )

    def test_special_days(self):
        self.assertFalse(cal.is_session('2026-01-15'))  # added three days before
        self.assertTrue(cal.is_session('2026-02-01'))  # a Sunday with a full session
        self.assertFalse(cal.is_session('2026-11-08'))  # Diwali session on a Sunday
        self.assertFalse(cal.is_session('2027-10-29'))  # Diwali session on a Friday
        self.assertEqual(
            cal.between('2027-10-27', '2027-11-02'), ['2027-10-27', '2027-10-28', '2027-11-01', '2027-11-02']
        )

    def test_after_the_official_list_every_weekday_counts(self):
        self.assertEqual(cal.official_until, '2027-12-31')
        self.assertEqual(cal.after('2027-12-31', 1), '2028-01-03')
        self.assertEqual(
            [cal.official_left(d) for d in ('2026-12-24', '2027-09-30', '2027-12-17', '2027-12-20')], [255, 65, 10, 9]
        )

    def test_last_ended(self):
        def at(s):
            return cal.last_ended(datetime.fromisoformat(s))

        self.assertEqual(at('2026-12-24T15:59+05:30'), '2026-12-23')
        self.assertEqual(at('2026-12-24T11:30+01:00'), '2026-12-24')  # 16:00 in India
        self.assertEqual(at('2026-12-27T12:00+05:30'), '2026-12-24')
        with self.assertRaises(ValueError):
            at('2026-12-24T17:00')  # no time zone

    def test_a_late_holiday(self):
        self.assertEqual(cal.without(['2027-01-12']).after('2027-01-11', 1), '2027-01-13')
        self.assertTrue(cal.is_session('2027-01-12'))  # the original is unchanged


class LoadTest(unittest.TestCase):
    def load_with(self, **changes):
        data = json.loads(HOLIDAYS.read_text()) | changes
        path = Path(tempfile.mkdtemp()) / 'holidays.json'
        path.write_text(json.dumps(data))
        return Calendar.load(path)

    def test_a_date_twice_is_refused(self):
        with self.assertRaises(ValueError):
            self.load_with(holidays=['2027-01-26', '2027-01-26'])

    def test_a_date_in_two_lists_is_refused(self):
        with self.assertRaises(ValueError):
            self.load_with(holidays=['2026-02-01'])  # also an extra session
