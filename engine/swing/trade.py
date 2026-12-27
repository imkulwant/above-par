"""The trade rule swing-v1, the one rule all Python code follows. The exit
advice on the device is a TypeScript copy in src/domain/rule.ts, and both
must pass fixtures/rule/cases.json. See "The trade rule" in docs/PLAN.md.

Changing this rule means recomputing every percentage the app shows."""

from collections.abc import Sequence
from typing import NamedTuple

from .ticks import round_to
from .types import Bar, Outcome, Plan

RULE = 'swing-v1'
# The stop and the target are checked from this session on. The entry day is session 1.
FIRST_SALE = 3
ATR_DAYS = 14


def atr14(bars: Sequence[Bar]) -> float:
    """The simple mean of the last 14 true ranges. A true range counts the gap
    from the close before, so it needs 15 bars."""
    if len(bars) < ATR_DAYS + 1:
        raise ValueError(f'{ATR_DAYS} true ranges need {ATR_DAYS + 1} bars')
    recent = bars[-(ATR_DAYS + 1) :]
    ranges = [
        max(bar.high - bar.low, abs(bar.high - before.close), abs(bar.low - before.close))
        for before, bar in zip(recent, recent[1:])
    ]
    return sum(ranges) / ATR_DAYS


def make_plan(close: float, atr: float, tick: float, hold: int) -> Plan:
    return Plan(
        limit=round_to(close + 0.5 * atr, tick, 'down'),
        stop=round_to(close - 2 * atr, tick, 'nearest'),
        target=round_to(close + 3 * atr, tick, 'nearest'),
        atr=atr,
        hold=hold,
    )


def rescale(plan: Plan, ratio: float) -> Plan:
    """After a split or bonus issue: `ratio` new shares for one old share. Not rounded to a tick."""
    return plan._replace(
        limit=plan.limit / ratio,
        stop=plan.stop / ratio,
        target=plan.target / ratio,
        atr=plan.atr / ratio,
    )


class _Sale(NamedTuple):
    at: str  # 'open' | 'close' of the next session that can trade
    reason: str


def _price(bar: Bar | None) -> Bar | None:
    """None for a session without a price. One price without trades is no trading either."""
    if bar is None or (bar.volume == 0 and bar.open == bar.high == bar.low == bar.close):
        return None
    return bar


def _locked(bar: Bar) -> bool:
    """Locked at its daily price limit all day: one single price, with trades."""
    return bar.open == bar.high == bar.low == bar.close


def follow(plan: Plan, sessions: Sequence[Bar | None], filled_at: float | None = None) -> Outcome:
    """What the plan did. sessions[0] is the entry session, None a session
    without a price. filled_at is a real purchase price, which replaces the fill."""
    if not sessions:
        return Outcome('waiting', None, None, None, None, None, 0)

    def not_filled() -> Outcome:
        return Outcome('not_filled', None, None, None, None, None, 1)

    if filled_at is not None:
        fill = filled_at
    else:
        first = _price(sessions[0])
        if first is None or _locked(first):
            return not_filled()
        if first.open <= plan.limit:
            fill = first.open
        elif first.low <= plan.limit:
            fill = plan.limit
        else:
            return not_filled()

    def closed(price: float, bar: Bar, reason: str, n: int) -> Outcome:
        return Outcome('closed', fill, price, bar.date, reason, (price - fill) / (2 * plan.atr), n)

    waiting: _Sale | None = None
    for n, raw in enumerate(sessions, start=1):
        bar = _price(raw)
        if bar is None:
            if n >= plan.hold and waiting is None:
                waiting = _Sale('close', 'time')
            continue
        locked = _locked(bar)
        if waiting is not None and not locked:
            return closed(bar.open if waiting.at == 'open' else bar.close, bar, waiting.reason, n)
        if n >= FIRST_SALE and waiting is None:
            if locked:
                if bar.close <= plan.stop:
                    waiting = _Sale('open', 'stop')
                elif bar.close >= plan.target:
                    waiting = _Sale('open', 'target')
            elif bar.open <= plan.stop:
                return closed(bar.open, bar, 'stop', n)
            elif bar.open >= plan.target:
                return closed(bar.open, bar, 'target', n)
            elif bar.low <= plan.stop:
                return closed(plan.stop, bar, 'stop', n)
            elif bar.high >= plan.target:
                return closed(plan.target, bar, 'target', n)
        if n >= plan.hold:
            if locked:
                waiting = _Sale('open', waiting.reason if waiting else 'time')
            else:
                return closed(bar.close, bar, 'time', n)
    return Outcome('open', fill, None, None, None, None, len(sessions))
