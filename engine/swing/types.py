"""Shared types of the engine. Field order is the order of the data files."""

from typing import NamedTuple


class Bar(NamedTuple):
    date: str
    open: float
    high: float
    low: float
    close: float
    volume: int


class Plan(NamedTuple):
    limit: float
    stop: float
    target: float
    atr: float
    hold: int


class Outcome(NamedTuple):
    status: str  # 'waiting' | 'not_filled' | 'open' | 'closed'
    fill: float | None
    exit: float | None
    exit_date: str | None
    reason: str | None  # 'target' | 'stop' | 'time'
    r: float | None
    session: int
