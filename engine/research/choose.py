"""Chooses the method, looks at 2026 once, and writes the model.

1. The candidates are the methods that pass all three tests on 2020 to 2025, in the order C, B.
2. 2026 is opened once, for A, B and the candidates, each trained on everything before it
   with the usual gap. engine/model/holdout-2026.json keeps the date, the key, the
   candidates and the log losses.
3. The first candidate with a lower log loss than every simpler method in 2026 wins, with
   beatsPar true. Otherwise it is method B with beatsPar false.
4. The published model is trained on all rows, 2026 included.

Run once: PYTHONPATH=engine engine/.venv/bin/python -m research.choose"""

import hashlib
import json
import random
import sys
from collections.abc import Sequence
from datetime import date
from pathlib import Path

import numpy as np

from research import walkforward
from research.dataset import HOLDS, Data, read
from research.download import FOLDER, ROOT, load_sessions
from research.methods import ALPHA, PULL, fit, known_rows, predict, profit_chance, regression_model
from research.walkforward import (
    COST,
    CHECKED_HOLD,
    METHODS,
    HoldoutError,
    cost_r,
    log_loss,
    month_range,
    passes,
    split,
)
from swing.calendar import HOLIDAYS
from swing.prices import BREAKS
from swing.setups import INPUTS, SETUPS

MODEL_DIR = ROOT / 'engine' / 'model'
HOLDOUT_FILE = MODEL_DIR / 'holdout-2026.json'
MODEL_FILE = MODEL_DIR / 'model.json'
CASES_FILE = ROOT / 'engine' / 'tests' / 'fixtures' / 'score_cases.json'
CANDIDATE_ORDER = ('C', 'B')
DIGITS = 10
CASE_COUNT = 20
CASE_SEED = 20
ODDS_KEYS = ('target', 'stop', 'time', 'timeQ', 'avgR')
REGRESSION_KEYS = ('inputs', 'mean', 'scale', 'classes', 'coef', 'intercept', 'avgRByClass', 'timeQ')


def _sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def config_key(manifest: dict) -> str:
    """SHA-256 of everything the result depends on."""
    parts = [manifest['fingerprint'], list(INPUTS), list(HOLDS), PULL, ALPHA, COST, _sha(BREAKS), _sha(HOLIDAYS)]
    return hashlib.sha256(json.dumps(parts).encode()).hexdigest()


def open_holdout(path: Path, key: str, candidates: Sequence[str], today: str | None = None) -> object:
    """The token for split(…, 2026, …). With the same key it opens again, so the
    report can be repeated. With another key, 2026 has been used."""
    if path.exists():
        stored = json.loads(path.read_text())
        if stored['key'] != key:
            raise HoldoutError(f'2026 was already used on {stored["date"]}. '
                               'New ideas can only be judged on sessions after that report.')
    else:
        path.parent.mkdir(parents=True, exist_ok=True)
        stored = {'date': today or date.today().isoformat(), 'key': key, 'candidates': list(candidates), 'logLoss': None}
        write_json(path, stored)
    return walkforward._issue_token()


def holdout_losses(data: Data, sessions: Sequence[str], methods: Sequence[str], token: object) -> dict:
    """The log loss in 2026 of each method, trained on everything before it."""
    out = {}
    for method in methods:
        out[method] = {}
        for hold in HOLDS:
            train, test = split(data, sessions, walkforward.HOLDOUT, hold, token=token)
            rates = predict(method, fit(method, data, train, hold), data, test)
            out[method][str(hold)] = log_loss(rates, data.label[test, HOLDS.index(hold)].astype(np.int64))
    return out


def choose(results: dict, holdout: dict) -> tuple[str, bool]:
    """(method, beatsPar)."""
    losses = {m: v[str(CHECKED_HOLD)] for m, v in holdout['logLoss'].items()}
    for method in CANDIDATE_ORDER:
        if not all(passes(method, results).values()):
            continue
        simpler = METHODS[: METHODS.index(method)]
        if all(losses[method] < losses[m] for m in simpler):
            return method, True
    return 'B', False


def _rounded(value):
    if isinstance(value, float):
        return float(f'{value:.{DIGITS}g}')
    if isinstance(value, dict):
        return {k: _rounded(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_rounded(v) for v in value]
    return value


def write_json(path: Path, value) -> None:
    """Numbers with 10 significant digits, keys in the given order, a line break at the end."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(_rounded(value), indent=2) + '\n')


def _months(days) -> tuple[list[str], dict[str, int]]:
    months = sorted({d[:7] for d in days})
    return months, {m: i for i, m in enumerate(months)}


def _se(days, values) -> float:
    """The standard error of a mean, with whole months drawn: month_range."""
    if len(days) == 0:
        return 0.0
    months, index = _months(days)
    totals = [0.0] * len(months)
    counts = [0] * len(months)
    for d, v in zip(days, values):
        totals[index[d[:7]]] += float(v)
        counts[index[d[:7]]] += 1
    return month_range(months, totals, counts)[2]


def _odds(fitted: dict, se: float, n: int | None = None) -> dict:
    odds = {key: fitted[key] for key in ODDS_KEYS}
    odds['se'] = se
    if n is not None:
        odds['n'] = n
    return odds


def model_json(data: Data, method: str, beats_par: bool, *, sessions: Sequence[str]) -> dict:
    """model.json, trained on all rows."""
    if method not in METHODS or (method == 'A' and beats_par):
        raise ValueError(f'method {method} with beatsPar {beats_par}')
    everything = np.arange(len(data.day))
    par, setups, regression = {}, {name: {} for name in SETUPS}, {}
    for hold in HOLDS:
        key, h = str(hold), HOLDS.index(hold)
        rows, _, _ = known_rows(data, everything, hold)
        won = data.r[rows, h] - cost_r(data.fill[rows, h], data.atr[rows]) > 0
        par_se = _se(data.day[rows], won)
        fitted = fit('B', data, everything, hold)
        par[key] = _odds(fitted['par'], par_se)
        for name in SETUPS:
            own = data.x[rows, INPUTS.index(name)] == 1.0
            n = fitted['setups'][name]['n']
            w = n / (n + PULL)
            se = max(_se(data.day[rows][own], won[own]) * w, par_se)
            setups[name][key] = _odds(fitted['setups'][name], se, n)
        if method == 'C':
            entry = fit('C', data, everything, hold)
            test_rows, rates = walkforward.predictions('C', data, sessions, hold)
            predicted = profit_chance(rates, cost_r(data.limit[test_rows], data.atr[test_rows]))
            actual = data.r[test_rows, h] - cost_r(data.fill[test_rows, h], data.atr[test_rows]) > 0
            regression[key] = {**{k: entry[k] for k in REGRESSION_KEYS},
                               'se': _se(data.day[test_rows], actual - predicted)}
    twenty, _, _ = known_rows(data, everything, CHECKED_HOLD)
    return {
        'schemaVersion': 1,
        'method': method,
        'beatsPar': bool(beats_par),
        'trainedTo': str(max(data.day[twenty])),
        'par': par,
        'setups': setups,
        'regression': regression if method == 'C' else None,
    }


def _invented_values(rng: random.Random) -> dict[str, float]:
    values = {name: 1.0 if rng.random() < 0.25 else 0.0 for name in SETUPS}
    values.update(
        rsi14=rng.uniform(15, 85),
        ret20=rng.gauss(0, 0.08),
        ret120=rng.gauss(0.05, 0.25),
        dist50_atr=rng.gauss(0, 3),
        dist200_atr=rng.gauss(1, 6),
        atr_pct=rng.uniform(0.01, 0.05),
        vol_ratio20=rng.uniform(0.3, 4),
        nifty_above200=float(rng.random() < 0.6),
        nifty_ret20=rng.gauss(0, 0.04),
    )
    return {name: float(values[name]) for name in INPUTS}


def score_cases(data: Data, model: dict) -> dict:
    """A fitted C and 20 invented rows with scikit-learn's own chances, for the
    Python and TypeScript scoring of Task 4.1."""
    if model['method'] != 'C' or model['regression'] is None:
        raise ValueError('score cases need a fitted C')
    rng = random.Random(CASE_SEED)
    values = [_invented_values(rng) for _ in range(CASE_COUNT)]
    x = np.array([[v[name] for name in INPUTS] for v in values])
    everything = np.arange(len(data.day))
    expected = []
    for hold in HOLDS:
        rows, labels, _ = known_rows(data, everything, hold)
        scaler, fitted = regression_model(data.x[rows], labels)
        if not np.allclose(fitted.coef_, model['regression'][str(hold)]['coef'], rtol=0, atol=1e-12):
            raise ValueError('the model was not fitted on these rows')
        expected.append(fitted.predict_proba(scaler.transform(x)))
    cases = [
        {'setups': [name for name in SETUPS if v[name] == 1.0], 'values': v,
         'expected': {str(hold): [float(p) for p in expected[h][i]] for h, hold in enumerate(HOLDS)}}
        for i, v in enumerate(values)
    ]
    return {'model': model, 'cases': cases}


def main() -> int:
    manifest = json.loads((FOLDER / 'manifest.json').read_text())
    data, fingerprint = read(FOLDER / 'dataset.npz')
    if fingerprint != manifest['fingerprint']:
        print('The dataset was built from another download. Run research.dataset first.')
        return 1
    sessions = load_sessions(FOLDER)
    results = walkforward.run(data, sessions)
    candidates = [m for m in CANDIDATE_ORDER if all(passes(m, results).values())]
    print(f'candidates after 2020 to 2025: {", ".join(candidates) or "none"}')

    token = open_holdout(HOLDOUT_FILE, config_key(manifest), candidates)
    stored = json.loads(HOLDOUT_FILE.read_text())
    stored['logLoss'] = holdout_losses(data, sessions, sorted({'A', 'B', *candidates}), token)
    write_json(HOLDOUT_FILE, stored)
    method, beats_par = choose(results, stored)
    for m, losses in stored['logLoss'].items():
        print(f'2026, log loss at {CHECKED_HOLD} sessions, {m}: {losses[str(CHECKED_HOLD)]:.4f}')
    print(f'chosen: method {method}, beatsPar {str(beats_par).lower()}')

    write_json(MODEL_FILE, model_json(data, method, beats_par, sessions=sessions))
    c_model = model_json(data, 'C', beats_par and method == 'C', sessions=sessions)
    write_json(CASES_FILE, score_cases(data, c_model))
    (FOLDER / 'walkforward.json').write_text(json.dumps(results, indent=2) + '\n')
    return 0


if __name__ == '__main__':
    sys.exit(main())
