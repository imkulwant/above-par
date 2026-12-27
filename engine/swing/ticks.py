"""The NSE's price steps ("ticks"). A broker refuses a price that is not a
whole number of steps.

The table and its timing were checked against the NSE's circular
NSE/CMTR/67133: https://nsearchives.nseindia.com/content/circulars/CMTR67133.pdf
A new step applies from the first session of a month and comes from the close
of the last session of the month before. The table is used for all ten years,
although the NSE had other steps before April 2025."""

import math
from collections.abc import Sequence

from .types import Bar

# (highest price, tick). A price above the last limit has a tick of 5.
TABLE = ((250, 0.01), (1000, 0.05), (5000, 0.1), (10000, 0.5), (20000, 1.0))
LAST_TICK = 5.0
# Room for float noise, such as 1012.5 / 0.1 = 10124.999999999998.
EPSILON = 1e-9


def tick_for(month_end_close: float) -> float:
    if month_end_close < TABLE[0][0]:
        return TABLE[0][1]
    for limit, tick in TABLE[1:]:
        if month_end_close <= limit:
            return tick
    return LAST_TICK


def round_to(price: float, tick: float, mode: str) -> float:
    """A whole number of ticks: 'nearest' (halves up), 'down' or 'up'. Two decimals."""
    steps = price / tick
    if mode == 'nearest':
        count = math.floor(steps + 0.5 + EPSILON)
    elif mode == 'down':
        count = math.floor(steps + EPSILON)
    elif mode == 'up':
        count = math.ceil(steps - EPSILON)
    else:
        raise ValueError(f'unknown rounding: {mode}')
    return round(count * tick, 2)


def entry_tick(bars: Sequence[Bar], entry_date: str) -> float:
    """The tick for the close of the last session before the month of entry_date."""
    month_start = entry_date[:8] + '01'
    before = [bar for bar in bars if bar.date < month_start]
    if not before:
        raise ValueError(f'no close before {month_start}')
    return tick_for(max(before, key=lambda bar: bar.date).close)
