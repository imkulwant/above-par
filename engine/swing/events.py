"""Announced result dates from the NSE's event calendar. A date is only ever
one the company announced, never an estimate."""

import json

EVENTS_URL = 'https://www.nseindia.com/api/event-calendar'
MONTHS = ('JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC')
KEYS = ('symbol', 'purpose', 'date')
RESULTS = 'financial results'


class EventsError(Exception):
    """The answer is not the expected calendar."""


def parse_date(text: str) -> str:
    """12-Jan-2027 to 2027-01-12, with a fixed month table."""
    try:
        day, month, year = text.strip().split('-')
        return f'{int(year):04d}-{MONTHS.index(month.upper()) + 1:02d}-{int(day):02d}'
    except ValueError as error:
        raise EventsError(f'not a date: {text!r}') from error


def parse_events(data: bytes, today: str) -> dict[str, str]:
    """Symbol to the earliest board meeting about financial results on or after today."""
    try:
        items = json.loads(data)
    except ValueError as error:
        raise EventsError('the answer is not JSON') from error
    if not isinstance(items, list) or not items:
        raise EventsError('the calendar is empty or not a list')
    out: dict[str, str] = {}
    for item in items:
        if not isinstance(item, dict) or any(key not in item for key in KEYS):
            raise EventsError('an item without symbol, purpose and date')
        if not str(item['purpose']).lower().startswith(RESULTS):
            continue
        day = parse_date(str(item['date']))
        symbol = str(item['symbol']).strip()
        if day >= today and (symbol not in out or day < out[symbol]):
            out[symbol] = day
    return out
