"""The only engine test that reads the real clock, because the spec asks for
it: the official holiday list must reach at least 10 sessions ahead."""

import unittest
from datetime import datetime, timezone

from swing.calendar import Calendar


class HorizonTest(unittest.TestCase):
    def test_the_holiday_list_reaches_far_enough(self):
        cal = Calendar.load()
        today = cal.last_ended(datetime.now(timezone.utc))
        self.assertGreaterEqual(
            cal.official_left(today),
            10,
            "Add next year's NSE holidays to engine/data/holidays.json. "
            'The circular is normally published in December.',
        )
