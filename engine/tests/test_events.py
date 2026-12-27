import json
import unittest
from pathlib import Path

from swing.events import EVENTS_URL, EventsError, parse_events, parse_date

FIXTURE = (Path(__file__).parent / 'fixtures' / 'event_calendar.json').read_bytes()


class EventsTest(unittest.TestCase):
    def test_address(self):
        self.assertEqual(EVENTS_URL, 'https://www.nseindia.com/api/event-calendar')

    def test_dates_use_a_fixed_month_table(self):
        self.assertEqual(parse_date('12-Jan-2027'), '2027-01-12')
        self.assertEqual(parse_date('05-DEC-2026'), '2026-12-05')
        with self.assertRaises(EventsError):
            parse_date('12-Jnr-2027')

    def test_only_financial_results_count_and_the_earliest_coming_date_wins(self):
        self.assertEqual(parse_events(FIXTURE, '2027-01-11'),
                         {'ALFA': '2027-01-12', 'GAMA': '2027-01-28', 'EPSI': '2027-01-18'})
        self.assertEqual(parse_events(FIXTURE, '2027-01-13')['ALFA'], '2027-04-20')

    def test_broken_answers_raise(self):
        for body in (b'<html>Access denied</html>', b'[]', json.dumps([{'symbol': 'ALFA'}]).encode(), b'{"a": 1}'):
            with self.assertRaises(EventsError, msg=body):
                parse_events(body, '2027-01-11')


if __name__ == '__main__':
    unittest.main()
