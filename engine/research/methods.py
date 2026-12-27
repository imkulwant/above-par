"""The three methods that turn the dataset into chances. Each has fit, which
returns the JSON of model.json for one holding time, and predict, which needs
only that JSON.

A (par): every row gets the shares of all training rows.
B (setups): a setup's own shares, pulled towards par by n / (n + 5000).
C (regression): a multinomial logistic regression on the 14 inputs."""

from typing import NamedTuple

import numpy as np
from numpy import ndarray

from research.dataset import HOLDS, LABELS, Data
from swing.setups import INPUTS, SETUPS

PULL = 5000
ALPHA = 100.0
POINTS = np.linspace(0, 100, 11)
FIELDS = ('target', 'stop', 'time', 'avgR', 'timeQ')


class Rates(NamedTuple):
    target: ndarray
    stop: ndarray
    time: ndarray
    timeQ: ndarray  # 11 columns
    avgR: ndarray


def _known(data: Data, rows: ndarray, hold: int) -> tuple[ndarray, ndarray, ndarray]:
    """The rows with label 0, 1 or 2, their labels and their r."""
    h = HOLDS.index(hold)
    rows = np.asarray(rows)
    rows = rows[data.label[rows, h] >= 0]
    return rows, data.label[rows, h].astype(np.int64), data.r[rows, h]


def _shares(labels: ndarray, r: ndarray) -> dict:
    if len(labels) == 0:
        raise ValueError('no rows to count')
    timed = r[labels == 2]
    q = np.percentile(timed, POINTS, method='linear') if len(timed) else np.zeros(11)
    return {
        'target': float(np.mean(labels == 0)),
        'stop': float(np.mean(labels == 1)),
        'time': float(np.mean(labels == 2)),
        'timeQ': [float(v) for v in q],
        'avgR': float(np.mean(r)),
    }


def _pulled(own: dict | None, par: dict, n: int) -> dict:
    if own is None:
        return {**par, 'n': n}
    w = n / (n + PULL)
    out = {key: w * own[key] + (1 - w) * par[key] for key in ('target', 'stop', 'time', 'avgR')}
    out['timeQ'] = [w * a + (1 - w) * b for a, b in zip(own['timeQ'], par['timeQ'])]
    return {**out, 'n': n}


def _fit_setups(data: Data, rows: ndarray, labels: ndarray, r: ndarray) -> dict:
    par = _shares(labels, r)
    setups = {}
    for name in SETUPS:
        mine = data.x[rows, INPUTS.index(name)] == 1.0
        n = int(np.sum(mine))
        own = _shares(labels[mine], r[mine]) if n else None
        if own is not None and not np.any(labels[mine] == 2):
            own['timeQ'] = par['timeQ']
        setups[name] = _pulled(own, par, n)
    return {'par': par, 'setups': setups}


def regression_model(x: ndarray, labels: ndarray):
    """scikit-learn's scaler and model, fitted. Uses no random numbers."""
    from sklearn.linear_model import LogisticRegression
    from sklearn.preprocessing import StandardScaler

    scaler = StandardScaler().fit(x)
    model = LogisticRegression(alpha=ALPHA, solver='lbfgs', max_iter=1000, tol=1e-6)
    model.fit(scaler.transform(x), labels)
    if list(model.classes_) != [0, 1, 2]:
        raise ValueError(f'the training rows lack a class: {list(model.classes_)}')
    return scaler, model


def known_rows(data: Data, rows: ndarray, hold: int) -> tuple[ndarray, ndarray, ndarray]:
    """The rows with label 0, 1 or 2, their labels and their r."""
    return _known(data, rows, hold)


def _fit_regression(data: Data, rows: ndarray, labels: ndarray, r: ndarray) -> dict:
    scaler, model = regression_model(data.x[rows], labels)
    return {
        'inputs': list(INPUTS),
        'mean': [float(v) for v in scaler.mean_],
        'scale': [float(v) for v in scaler.scale_],
        'classes': list(LABELS),
        'coef': [[float(v) for v in row] for row in model.coef_],
        'intercept': [float(v) for v in model.intercept_],
        'avgRByClass': [float(np.mean(r[labels == k])) for k in range(3)],
        'timeQ': _shares(labels, r)['timeQ'],
    }


def fit(method: str, data: Data, rows: ndarray, hold: int) -> dict:
    """JSON-ready: par's Odds for A, { par, setups } for B, one holding time of
    regression for C. se is added when the model is written."""
    rows, labels, r = _known(data, rows, hold)
    if method == 'A':
        return _shares(labels, r)
    if method == 'B':
        return _fit_setups(data, rows, labels, r)
    if method == 'C':
        return _fit_regression(data, rows, labels, r)
    raise ValueError(f'unknown method: {method}')


def _same(odds: dict, n: int) -> Rates:
    return Rates(*(np.full(n, odds[k]) for k in ('target', 'stop', 'time')),
                 np.tile(np.asarray(odds['timeQ'], dtype=np.float64), (n, 1)), np.full(n, odds['avgR']))


def _predict_setups(fitted: dict, data: Data, rows: ndarray) -> Rates:
    n = len(rows)
    weights = np.zeros((n, len(SETUPS)))
    for j, name in enumerate(SETUPS):
        weights[:, j] = (data.x[rows, INPUTS.index(name)] == 1.0) * fitted['setups'][name]['n']
    total = weights.sum(axis=1)
    par = _same(fitted['par'], n)
    out = {}
    for key in ('target', 'stop', 'time', 'avgR'):
        values = np.array([fitted['setups'][name][key] for name in SETUPS])
        mixed = np.divide(weights @ values, total, out=np.zeros(n), where=total > 0)
        out[key] = np.where(total > 0, mixed, getattr(par, key))
    q = np.array([fitted['setups'][name]['timeQ'] for name in SETUPS])
    mixed = np.divide(weights @ q, total[:, None], out=np.zeros((n, 11)), where=total[:, None] > 0)
    out['timeQ'] = np.where(total[:, None] > 0, mixed, par.timeQ)
    return Rates(**out)


def _predict_regression(fitted: dict, data: Data, rows: ndarray) -> Rates:
    z = (data.x[rows] - np.asarray(fitted['mean'])) / np.asarray(fitted['scale'])
    logits = z @ np.asarray(fitted['coef']).T + np.asarray(fitted['intercept'])
    logits -= logits.max(axis=1, keepdims=True)
    chances = np.exp(logits)
    chances /= chances.sum(axis=1, keepdims=True)
    n = len(rows)
    return Rates(chances[:, 0], chances[:, 1], chances[:, 2],
                 np.tile(np.asarray(fitted['timeQ'], dtype=np.float64), (n, 1)),
                 chances @ np.asarray(fitted['avgRByClass']))


def predict(method: str, fitted: dict, data: Data, rows: ndarray) -> Rates:
    rows = np.asarray(rows)
    if method == 'A':
        return _same(fitted, len(rows))
    if method == 'B':
        return _predict_setups(fitted, data, rows)
    if method == 'C':
        return _predict_regression(fitted, data, rows)
    raise ValueError(f'unknown method: {method}')


def profit_chance(rates: Rates, cost_r: ndarray) -> ndarray:
    """target + time × the share of trades ending on the last day above cost_r.
    The share is read from the 11 points with straight lines between them: 1
    below the lowest point, 0 from the highest point on."""
    cost_r = np.broadcast_to(np.asarray(cost_r, dtype=np.float64), rates.target.shape)
    above = np.empty(len(cost_r))
    for i, (q, c) in enumerate(zip(rates.timeQ, cost_r)):
        if c < q[0]:
            above[i] = 1.0
        elif c >= q[-1]:
            above[i] = 0.0
        else:
            k = int(np.searchsorted(q, c, side='right')) - 1
            low, high = q[k], q[k + 1]
            part = (c - low) / (high - low) if high > low else 0.0
            above[i] = 1.0 - (k + part) / 10
    return rates.target + rates.time * above
