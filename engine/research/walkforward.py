"""Tests the methods year by year, 2020 to 2025: each year is predicted by a
model trained only on trades that had ended before it began. 2026 stays closed
until Task 3.6.

Run: PYTHONPATH=engine engine/.venv/bin/python -m research.walkforward
Writes .research/walkforward.json and prints totals only."""

import json
import random
import sys
from collections.abc import Sequence

import numpy as np
from numpy import ndarray

from research.dataset import HOLDS, Data, read
from research.download import FOLDER, load_sessions
from research.methods import Rates, fit, predict, profit_chance

YEARS = (2020, 2021, 2022, 2023, 2024, 2025)
HOLDOUT = 2026
METHODS = ('A', 'B', 'C')
COST = 0.15  # percent per side
MIN_STOCKS = 100
TOP = 10
DRAWS = 1000
CALIBRATION_LIMIT = 0.03
CHECKED_HOLD = 20


class HoldoutError(Exception):
    """2026 may be looked at once, in Task 3.6."""


class _Token:
    """Made only by research.choose.open_holdout, through _issue_token."""


_ISSUED: list[_Token] = []


def _issue_token() -> _Token:
    token = _Token()
    _ISSUED.append(token)
    return token


def cost_r(price: ndarray, atr: ndarray, cost: float = COST) -> ndarray:
    """The cost of a purchase and a sale, in R: cost per side × price ÷ ATR."""
    return cost / 100 * price / atr


def split(data: Data, sessions: Sequence[str], year: int, hold: int, token: object | None = None) -> tuple[ndarray, ndarray]:
    """Training rows end their last possible exit, session `hold` after the
    signal day, before the first session of the year. Test rows are the signal
    days in the year. Only rows with label 0, 1 or 2."""
    if year >= HOLDOUT and not any(token is issued for issued in _ISSUED):
        raise HoldoutError(f'{year} stays closed until Task 3.6.')
    h = HOLDS.index(hold)
    position = {day: k for k, day in enumerate(sessions)}
    first = next(k for k, day in enumerate(sessions) if day >= f'{year}-01-01')
    known = data.label[:, h] >= 0
    exit_at = np.array([position[day] + hold for day in data.day])
    train = np.flatnonzero(known & (exit_at < first))
    in_year = np.char.startswith(data.day.astype(str), str(year))
    test = np.flatnonzero(known & in_year)
    return train, test


def log_loss(rates: Rates, labels: ndarray) -> float:
    chances = np.column_stack([rates.target, rates.stop, rates.time])
    happened = chances[np.arange(len(labels)), labels]
    return float(np.mean(-np.log(np.clip(happened, 1e-15, 1.0))))


def top_ten(day: ndarray, symbol: ndarray, chance: ndarray, avg_after_cost: ndarray, *,
            min_stocks: int = MIN_STOCKS) -> ndarray:
    """The rows of the best 10 on each day with at least 100 stocks: by chance,
    then by average after costs, then by symbol from A to Z."""
    order = np.lexsort((symbol, -avg_after_cost, -chance, day))
    picked = []
    _, starts, counts = np.unique(day[order], return_index=True, return_counts=True)
    for start, count in zip(starts, counts):
        if count >= min_stocks:
            picked.extend(order[start : start + TOP])
    return np.array(picked, dtype=np.int64)


def month_range(months, totals, counts, draws: int = DRAWS, seed: int = 1) -> tuple[float, float, float]:
    """Draws as many months as there are, with replacement. Each draw is
    Σ totals ÷ Σ counts. Returns the 26th and 975th of 1,000 sorted draws, and
    their standard deviation."""
    rng = random.Random(seed)
    k = len(months)
    values = []
    for _ in range(draws):
        pick = rng.choices(range(k), k=k)
        values.append(sum(totals[i] for i in pick) / sum(counts[i] for i in pick))
    values.sort()
    mean = sum(values) / draws
    se = (sum((v - mean) ** 2 for v in values) / draws) ** 0.5
    return values[int(0.025 * draws)], values[int(0.975 * draws) - 1], se


def tenths(chance: ndarray, won: ndarray) -> list[tuple[int, float, float]]:
    """Ten groups of equal size, by chance. The rows come sorted by day, then
    symbol, so a stable sort keeps that order for equal chances."""
    order = np.argsort(chance, kind='stable')
    return [(len(g), float(np.mean(chance[g])), float(np.mean(won[g]))) for g in np.array_split(order, 10)]


def evaluate(data: Data, rows: ndarray, rates: Rates, hold: int, cost: float = COST) -> dict:
    """Log loss, the top 10 against its day with its month range, and calibration."""
    h = HOLDS.index(hold)
    labels = data.label[rows, h].astype(np.int64)
    ranking_cost = cost_r(data.limit[rows], data.atr[rows], cost)
    chance = profit_chance(rates, ranking_cost)
    after = data.r[rows, h] - cost_r(data.fill[rows, h], data.atr[rows], cost)
    picked = top_ten(data.day[rows], data.symbol[rows], chance, rates.avgR - ranking_cost)
    day = data.day[rows]
    by_day: dict[str, list[float]] = {}
    for i in picked:
        by_day.setdefault(day[i], []).append(after[i])
    days = sorted(by_day)
    day_mean = {d: float(np.mean(after[day == d])) for d in days}
    gains = [float(np.mean(by_day[d])) - day_mean[d] for d in days]
    months = sorted({d[:7] for d in days})
    totals = [sum(g for d, g in zip(days, gains) if d[:7] == m) for m in months]
    counts = [sum(1 for d in days if d[:7] == m) for m in months]
    low, high, se = month_range(months, totals, counts) if months else (float('nan'),) * 3
    return {
        'rows': int(len(rows)),
        'logLoss': log_loss(rates, labels),
        'days': len(days),
        'topTen': float(np.mean(gains)) if gains else float('nan'),
        'topTenRange': [low, high, se],
        'tenths': tenths(chance, after > 0),
    }


def passes(method: str, results: dict) -> dict[str, bool]:
    """At 20 sessions: lower log loss than every simpler method, the low end of
    the top 10's range above 0, and every tenth within 3 points."""
    if method == 'A':
        return {'lossLower': False, 'topTen': False, 'calibrated': False}
    simpler = METHODS[: METHODS.index(method)]
    mine = results[method][CHECKED_HOLD]
    return {
        'lossLower': all(mine['logLoss'] < results[m][CHECKED_HOLD]['logLoss'] for m in simpler),
        'topTen': bool(mine['topTenRange'][0] > 0),
        'calibrated': all(abs(predicted - actual) <= CALIBRATION_LIMIT for _, predicted, actual in mine['tenths']),
    }


def predictions(method: str, data: Data, sessions: Sequence[str], hold: int) -> tuple[ndarray, Rates]:
    """The test rows of 2020 to 2025 and their predictions, each year from its own model."""
    all_rows, parts = [], []
    for year in YEARS:
        train, test = split(data, sessions, year, hold)
        fitted = fit(method, data, train, hold)
        all_rows.append(test)
        parts.append(predict(method, fitted, data, test))
    rows = np.concatenate(all_rows)
    return rows, Rates(*(np.concatenate([getattr(p, f) for p in parts]) for f in Rates._fields))


def run(data: Data, sessions: Sequence[str]) -> dict:
    results: dict = {}
    for method in METHODS:
        results[method] = {}
        for hold in HOLDS:
            rows, rates = predictions(method, data, sessions, hold)
            results[method][hold] = evaluate(data, rows, rates, hold)
    return results


def main() -> int:
    data, _ = read(FOLDER / 'dataset.npz')
    sessions = load_sessions(FOLDER)
    results = run(data, sessions)
    (FOLDER / 'walkforward.json').write_text(json.dumps(results, indent=2) + '\n')
    print(f'signal days {YEARS[0]} to {YEARS[-1]}, costs {COST}% per side')
    print('| Method | Hold | Log loss | Top 10 against its day, R | 95% range |')
    for method in METHODS:
        for hold in HOLDS:
            r = results[method][hold]
            low, high, _ = r['topTenRange']
            print(f'| {method} | {hold} | {r["logLoss"]:.4f} | {r["topTen"]:+.3f} | {low:+.3f} to {high:+.3f} |')
    for method in METHODS:
        print(method, passes(method, results))
    return 0


if __name__ == '__main__':
    sys.exit(main())
