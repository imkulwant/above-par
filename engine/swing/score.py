"""The odds of one stock from engine/model/model.json, with `math` only.

A: par. B: the matching setups, weighted by n, or par without one.
C: a multinomial logistic regression on the 14 inputs."""

import math
from collections.abc import Mapping, Sequence

HOLDS = ('5', '10', '20', '40', '60')
KEYS = ('target', 'stop', 'time', 'avgR', 'se')


def _odds(o: Mapping) -> dict:
    return {'target': o['target'], 'stop': o['stop'], 'time': o['time'], 'timeQ': list(o['timeQ']),
            'avgR': o['avgR'], 'se': o['se']}


def _setups(model: dict, setups: Sequence[str], hold: str) -> dict:
    found = [model['setups'][name][hold] for name in setups if name in model['setups']]
    found = [o for o in found if o['n'] > 0]
    if not found:
        return _odds(model['par'][hold])
    total = sum(o['n'] for o in found)
    mixed = {key: sum(o['n'] * o[key] for o in found) / total for key in KEYS}
    q = [sum(o['n'] * o['timeQ'][i] for o in found) / total for i in range(11)]
    return {'target': mixed['target'], 'stop': mixed['stop'], 'time': mixed['time'], 'timeQ': q,
            'avgR': mixed['avgR'], 'se': mixed['se']}


def _regression(entry: dict, values: Mapping[str, float]) -> dict:
    z = [(values[name] - m) / s for name, m, s in zip(entry['inputs'], entry['mean'], entry['scale'])]
    logits = [sum(c * v for c, v in zip(row, z)) + b for row, b in zip(entry['coef'], entry['intercept'])]
    top = max(logits)
    weights = [math.exp(v - top) for v in logits]
    total = sum(weights)
    target, stop, time = (w / total for w in weights)
    avg = sum(p * a for p, a in zip((target, stop, time), entry['avgRByClass']))
    return {'target': target, 'stop': stop, 'time': time, 'timeQ': list(entry['timeQ']), 'avgR': avg,
            'se': entry['se']}


def score(model: dict, setups: list[str], values: dict[str, float]) -> dict[str, dict]:
    """Hold as text -> Odds. setups are the stock's new setups, values its inputs."""
    method = model['method']
    if method == 'A':
        return {h: _odds(model['par'][h]) for h in HOLDS}
    if method == 'B':
        return {h: _setups(model, setups, h) for h in HOLDS}
    if method == 'C':
        return {h: _regression(model['regression'][h], values) for h in HOLDS}
    raise ValueError(f'unknown method: {method}')
