"""The NSE's trading sessions. engine/data/holidays.json holds the official
holidays up to `officialUntil`, the extra sessions on a weekend, and the short
sessions (Diwali and two short test sessions in 2024), which never count.
After `officialUntil` every weekday counts as a session."""

import json
from collections.abc import Iterable
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

HOLIDAYS = Path(__file__).parent.parent / 'data' / 'holidays.json'
INDIA = timezone(timedelta(hours=5, minutes=30))
# The bar of a session is taken as final from this hour in India.
FINAL_HOUR = 16
ONE_DAY = timedelta(days=1)


class Calendar:
    def __init__(self, official_until: str, holidays: Iterable[str], extra: Iterable[str], short: Iterable[str]):
        self.official_until = official_until
        self._holidays = frozenset(holidays)
        self._extra = frozenset(extra)
        self._short = frozenset(short)

    @classmethod
    def load(cls, path: Path = HOLIDAYS) -> 'Calendar':
        data = json.loads(path.read_text())
        lists = (data['holidays'], data['extraSessions'], data['shortSessions'])
        seen: set[str] = set()
        for days in lists:
            for day in days:
                date.fromisoformat(day)
                if day in seen:
                    raise ValueError(f'{day} is listed twice in {path.name}')
                seen.add(day)
        return cls(data['officialUntil'], *lists)

    def is_session(self, day: str) -> bool:
        if day in self._short:
            return False
        if day in self._extra:
            return True
        return day not in self._holidays and date.fromisoformat(day).weekday() < 5

    def between(self, first: str, last: str) -> list[str]:
        """The sessions from first to last, both included."""
        out = []
        current, end = date.fromisoformat(first), date.fromisoformat(last)
        while current <= end:
            if self.is_session(current.isoformat()):
                out.append(current.isoformat())
            current += ONE_DAY
        return out

    def after(self, day: str, n: int) -> str:
        """The nth session after day: 1 is the entry session, `hold` the last exit."""
        if n < 1:
            raise ValueError('n starts at 1')
        current = date.fromisoformat(day)
        while n:
            current += ONE_DAY
            if self.is_session(current.isoformat()):
                n -= 1
        return current.isoformat()

    def last_ended(self, now: datetime) -> str:
        """The last session whose bar is final. Today counts from 16:00 in India."""
        if now.tzinfo is None:
            raise ValueError('the time needs a time zone')
        local = now.astimezone(INDIA)
        current = local.date()
        if local.hour >= FINAL_HOUR and self.is_session(current.isoformat()):
            return current.isoformat()
        current -= ONE_DAY
        while not self.is_session(current.isoformat()):
            current -= ONE_DAY
        return current.isoformat()

    def official_left(self, day: str) -> int:
        """The official sessions after day, up to officialUntil."""
        first = (date.fromisoformat(day) + ONE_DAY).isoformat()
        return len(self.between(first, self.official_until))

    def without(self, days: Iterable[str]) -> 'Calendar':
        """A copy where these days are no session, for a holiday the nightly job finds."""
        days = frozenset(days)
        return Calendar(self.official_until, self._holidays | days, self._extra - days, self._short)
