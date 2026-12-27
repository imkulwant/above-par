"""The five setups and the inputs of the model.

rsi and find_setups: from day-trader-skill, trader-scanner/scan.py, commit
3d0f4ef, MIT. See engine/THIRD_PARTY.md. They are copied unchanged."""

from collections.abc import Sequence

from .trade import atr14
from .types import Bar

SETUPS = ('breakout_20d', 'bull_flag', 'oversold', 'oversold_bounce', 'reclaim_ma20')
INPUTS = (
    *SETUPS,
    'rsi14',
    'ret20',
    'ret120',
    'dist50_atr',
    'dist200_atr',
    'atr_pct',
    'vol_ratio20',
    'nifty_above200',
    'nifty_ret20',
)
# RSI depends on where it starts, so the setups always see this many closes.
WINDOW = 64
MIN_BARS = 200
VOLUME_CAP = 10.0


# ---------------------------------------------------------------- from day-trader-skill, unchanged

def rsi(closes, n=14):
    """Wilder's RSI on closes (the same math as the reel's refs/scan.py)."""
    if len(closes) < n + 1:
        return None
    g = [max(0.0, closes[i] - closes[i - 1]) for i in range(1, len(closes))]
    lo = [max(0.0, closes[i - 1] - closes[i]) for i in range(1, len(closes))]
    ag, al = sum(g[:n]) / n, sum(lo[:n]) / n
    for i in range(n, len(g)):
        ag = (ag * (n - 1) + g[i]) / n
        al = (al * (n - 1) + lo[i]) / n
    return 100 - 100 / (1 + ag / al) if al else 100.0


def find_setups(closes):
    """closes (oldest first, >= 30) -> (setup keys, numbers)."""
    c = closes
    last = c[-1]
    hi20 = max(c[-21:-1])
    ma20 = sum(c[-20:]) / 20.0
    ma20_prev = sum(c[-21:-1]) / 20.0
    run = c[-6] / c[-16] - 1
    rng5 = (max(c[-5:]) - min(c[-5:])) / last
    r = rsi(c)
    r_prev = rsi(c[:-1])
    tags = []
    if last > hi20:
        tags.append("breakout_20d")
    if run > 0.10 and rng5 < 0.05:
        tags.append("bull_flag")
    if c[-2] < ma20_prev and last > ma20:
        tags.append("reclaim_ma20")
    if r is not None and r < 30:
        tags.append("oversold")
    if r_prev is not None and r_prev < 30 and last > c[-2]:
        tags.append("oversold_bounce")
    return tags, {"rsi": r, "rsi_prev": r_prev, "high20": hi20, "ma20": ma20,
                  "run_pct": run * 100, "range5_pct": rng5 * 100}


# ---------------------------------------------------------------- this app


def new_setups(closes: Sequence[float]) -> list[str]:
    """The setups that appear on the last close and not on the one before,
    each seen through the last 64 closes. Fewer than 65 closes: none."""
    if len(closes) < WINDOW + 1:
        return []
    now = find_setups(list(closes[-WINDOW:]))[0]
    before = find_setups(list(closes[-WINDOW - 1 : -1]))[0]
    return [setup for setup in SETUPS if setup in now and setup not in before]


def _mean(values: Sequence[float]) -> float:
    return sum(values) / len(values)


def inputs(bars: Sequence[Bar], nifty_closes: Sequence[float]) -> dict[str, float]:
    """The model's inputs on the last bar, in the order of INPUTS. Bars are the
    sessions with a price, so a missing day is skipped, not counted."""
    if len(bars) < MIN_BARS or len(nifty_closes) < MIN_BARS:
        raise ValueError(f'the inputs need {MIN_BARS} bars and {MIN_BARS} index closes')
    atr = atr14(bars)
    if atr == 0:
        raise ValueError('an ATR of 0')
    closes = [bar.close for bar in bars]
    last = closes[-1]
    found = new_setups(closes)
    volumes = [bar.volume for bar in bars[-21:-1]]
    volume_mean = _mean(volumes)
    values = {setup: 1.0 if setup in found else 0.0 for setup in SETUPS}
    values.update(
        rsi14=rsi(closes[-WINDOW:]),
        ret20=last / closes[-21] - 1,
        ret120=last / closes[-121] - 1,
        dist50_atr=(last - _mean(closes[-50:])) / atr,
        dist200_atr=(last - _mean(closes[-200:])) / atr,
        atr_pct=atr / last,
        vol_ratio20=min(bars[-1].volume / volume_mean, VOLUME_CAP) if volume_mean else VOLUME_CAP,
        nifty_above200=1.0 if nifty_closes[-1] >= _mean(nifty_closes[-200:]) else 0.0,
        nifty_ret20=nifty_closes[-1] / nifty_closes[-21] - 1,
    )
    return {name: float(values[name]) for name in INPUTS}
