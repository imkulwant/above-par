"""The report: npm run research. Builds the dataset if its fingerprint changed,
runs everything, and writes engine/model/model.json, REPORT.md and
backtest.json, and engine/tests/fixtures/score_cases.json. All four are
generated and never edited by hand.

npm run research -- --retrain is for later, at most every three months, after
a new download: it keeps method and beatsPar from model.json, fits again on
all rows and never opens 2026.

The report shows totals only, never one stock's chance."""

import argparse
import json
import platform
import sys
from collections.abc import Sequence
from datetime import date
from importlib import metadata
from pathlib import Path

import numpy as np

from research import walkforward
from research.choose import (
    CANDIDATE_ORDER,
    CASES_FILE,
    MODEL_DIR,
    choose,
    config_key,
    holdout_losses,
    model_json,
    open_holdout,
    score_cases,
    write_json,
)
from research.dataset import HOLDS, Data, build, read, save
from research.download import FOLDER, load_sessions
from research.methods import PULL, known_rows, profit_chance
from research.walkforward import COST, YEARS, cost_r, month_range, passes, top_ten
from swing.setups import INPUTS, SETUPS

COSTS = tuple(round(0.05 * i, 2) for i in range(16))  # 0% to 0.75% per side
CHECKED = 20
PACKAGES = ('numpy', 'scipy', 'scikit-learn')
LABEL_NAMES = {'A': 'par (A)', 'B': 'setups (B)', 'C': 'regression (C)'}


def _dataset(folder: Path, manifest: dict) -> Data:
    path = folder / 'dataset.npz'
    if path.exists():
        data, fingerprint = read(path)
        if fingerprint == manifest['fingerprint']:
            return data
    data = build(folder)
    save(data, path, manifest['fingerprint'])
    return data


def _in_years(data: Data, rows: np.ndarray) -> np.ndarray:
    years = data.day[rows].astype('<U4').astype(int)
    return rows[(years >= YEARS[0]) & (years <= YEARS[-1])]


def _after(data: Data, rows: np.ndarray, h: int, cost: float = COST) -> np.ndarray:
    return data.r[rows, h] - cost_r(data.fill[rows, h], data.atr[rows], cost)


def _month_range(days, values) -> tuple[float, float, float]:
    months = sorted({d[:7] for d in days})
    index = {m: i for i, m in enumerate(months)}
    totals, counts = [0.0] * len(months), [0] * len(months)
    for d, v in zip(days, values):
        totals[index[d[:7]]] += float(v)
        counts[index[d[:7]]] += 1
    return month_range(months, totals, counts) if months else (float('nan'),) * 3


def _ranked(data: Data, rows: np.ndarray, rates, cost: float) -> tuple[np.ndarray, np.ndarray]:
    """The chances at this cost and the rows of the daily top 10."""
    ranking = cost_r(data.limit[rows], data.atr[rows], cost)
    chance = profit_chance(rates, ranking)
    picked = top_ten(data.day[rows], data.symbol[rows], chance, rates.avgR - ranking)
    return chance, picked


def _break_even(data: Data, rows: np.ndarray, h: int) -> float:
    """The cost per side, in percent, at which the trades make nothing: 100 × Σ r ÷ Σ (fill ÷ ATR)."""
    return float(100 * np.sum(data.r[rows, h]) / np.sum(data.fill[rows, h] / data.atr[rows]))


def _next_training(as_of: str) -> str:
    d = date.fromisoformat(as_of)
    month = d.month + 3
    year, month = d.year + (month - 1) // 12, (month - 1) % 12 + 1
    for day in range(d.day, 0, -1):
        try:
            return date(year, month, day).isoformat()
        except ValueError:
            continue
    raise ValueError(as_of)


def compute(data: Data, sessions: Sequence[str], manifest: dict, key: str, method: str, beats_par: bool,
            holdout: dict, results: dict, model: dict, exits_result: dict, replay_result: dict) -> dict:
    everything = np.arange(len(data.day))
    h20 = HOLDS.index(CHECKED)

    par_holds = []
    for hold in HOLDS:
        h = HOLDS.index(hold)
        rows = _in_years(data, known_rows(data, everything, hold)[0])
        labels, after = data.label[rows, h], _after(data, rows, h)
        par_holds.append({'hold': hold, 'target': float(np.mean(labels == 0)), 'stop': float(np.mean(labels == 1)),
                          'time': float(np.mean(labels == 2)), 'profit': float(np.mean(after > 0)),
                          'averageR': float(np.mean(after))})
    rows20 = _in_years(data, known_rows(data, everything, CHECKED)[0])
    par_years = []
    for year in YEARS:
        mine = rows20[np.char.startswith(data.day[rows20].astype(str), str(year))]
        after = _after(data, mine, h20)
        par_years.append({'year': year, 'profit': float(np.mean(after > 0)), 'averageR': float(np.mean(after))})

    all20 = known_rows(data, everything, CHECKED)[0]
    won20 = _after(data, all20, h20) > 0
    par_rate = float(np.mean(won20))
    setups = []
    for name in SETUPS:
        own = data.x[all20, INPUTS.index(name)] == 1.0
        n = int(np.sum(own))
        w = n / (n + PULL)
        rate = float(np.mean(won20[own])) if n else par_rate
        low, high, _ = _month_range(data.day[all20][own], won20[own])
        setups.append({'name': name, 'n': n, 'own': rate, 'pulled': w * rate + (1 - w) * par_rate,
                       'low': low, 'high': high})

    test_rows, rates = walkforward.predictions(method, data, sessions, CHECKED)
    costs = []
    for cost in COSTS:
        _, picked = _ranked(data, test_rows, rates, cost)
        after = _after(data, test_rows, h20, cost)
        low, high, _ = _month_range(data.day[test_rows][picked], after[picked])
        costs.append({'cost': cost, 'parProfit': float(np.mean(after > 0)), 'parR': float(np.mean(after)),
                      'topProfit': float(np.mean(after[picked] > 0)), 'topR': float(np.mean(after[picked])),
                      'topLow': low, 'topHigh': high})
    _, picked = _ranked(data, test_rows, rates, COST)
    break_even = {'par': _break_even(data, test_rows, h20), 'top': _break_even(data, test_rows[picked], h20)}

    backtest_rows = []
    for hold in HOLDS:
        h = HOLDS.index(hold)
        rows, hold_rates = walkforward.predictions(method, data, sessions, hold)
        chance, picked = _ranked(data, rows, hold_rates, COST)
        after = _after(data, rows, h)
        backtest_rows.append({'hold': hold, 'trades': int(len(picked)), 'predicted': float(np.mean(chance[picked])),
                              'actual': float(np.mean(after[picked] > 0)), 'par': float(np.mean(after > 0)),
                              'averageR': float(np.mean(after[picked]))})

    stored = holdout.get('logLoss') or {}
    chosen = results[method][CHECKED]
    return {
        'method': method,
        'beatsPar': bool(beats_par),
        'trainedTo': model['trainedTo'],
        'costPerSide': COST,
        'years': [YEARS[0], YEARS[-1]],
        'answer': {'gain': chosen['topTen'], 'range': chosen['topTenRange'][:2]},
        'par': {'holds': par_holds, 'years': par_years},
        'methods': {
            'logLoss': {m: {str(hold): results[m][hold]['logLoss'] for hold in HOLDS} for m in walkforward.METHODS},
            'passes': {m: passes(m, results) for m in walkforward.METHODS},
            'holdout': {'date': holdout['date'], 'candidates': holdout['candidates'],
                        'logLoss': {m: v[str(CHECKED)] for m, v in sorted(stored.items())}},
        },
        'setups': setups,
        'calibration': [list(t) for t in chosen['tenths']],
        'costs': costs,
        'breakEven': break_even,
        'backtest': backtest_rows,
        'exits': exits_result,
        'replay': replay_result,
        'repeat': {
            'asOf': manifest['asOf'], 'fingerprint': manifest['fingerprint'], 'key': key,
            'packages': {'python': platform.python_version(), **{p: metadata.version(p) for p in PACKAGES}},
            'nextTraining': _next_training(manifest['asOf']),
        },
    }


def _pct(x: float) -> str:
    """Whole percentages, for the text."""
    return f'{round(100 * x)}%'


def _p1(x: float) -> str:
    return f'{100 * x:.1f}%'


def _r(x: float) -> str:
    return f'{x:+.3f}'


def _yes(flag: bool) -> str:
    return 'yes' if flag else 'no'


def render(f: dict) -> str:
    years = f'{f["years"][0]} to {f["years"][1]}'
    cost = f'{f["costPerSide"]:.2f}%'
    out = ['# Above Par: what the test found', '',
           f'Signal days {years}, each year predicted by a model trained only on trades that had ended before it. '
           f'Costs are {cost} per side unless a table says otherwise. R is the distance from the fill to the stop, '
           'two ATR. A trade makes a profit when it ends above its costs.', '']

    out += ['## 1. The answer', '']
    if f['beatsPar']:
        low, high = f['answer']['range']
        out.append(f'Method {f["method"]} beat par: its top 10 made {f["answer"]["gain"]:.3f}R more per trade than '
                   f"that day's average stock (95% range {low:.3f}R to {high:.3f}R).")
    else:
        out.append('Nothing beat par. The app will show chances close to par.')
        low, high = f['answer']['range']
        worst = max(abs(predicted - actual) for _, predicted, actual in f['calibration'])
        points = round(100 * worst)
        spread = (f'the 95% range, {low:.3f}R to {high:.3f}R, includes 0' if low <= 0 else
                  f'the 95% range was {low:.3f}R to {high:.3f}R')
        out.append(f'At 20 sessions the top 10 of method {f["method"]} made {f["answer"]["gain"]:.3f}R more per trade '
                   f"than that day's average stock, but {spread}, and its chances were up to {points} "
                   f'{"point" if points == 1 else "points"} off in a tenth (section 5).')
    top = f['breakEven']['top']
    if top > 0:
        out.append(f'The top 10 still made money up to a cost of {top:.2f}% per side, at 20 sessions. '
                   f'The average stock did up to {f["breakEven"]["par"]:.2f}%.')
        unclear = next((c['cost'] for c in f['costs'] if c['topLow'] <= 0), None)
        if unclear is not None:
            out.append(f'From {unclear:.2f}% per side, the 95% range of the top 10 includes a loss (section 6).')
    else:
        out.append('At 20 sessions the top 10 did not make money even without costs.')
    out.append('')

    out += ['## 2. Par', '', f'All stocks, signal days {years}, costs {cost} per side.', '',
            '| Sessions | Target | Stop | Last day | Profit | Average R |', '| --- | --- | --- | --- | --- | --- |']
    for row in f['par']['holds']:
        out.append(f'| {row["hold"]} | {_p1(row["target"])} | {_p1(row["stop"])} | {_p1(row["time"])} | '
                   f'{_p1(row["profit"])} | {_r(row["averageR"])} |')
    out += ['', 'Each year, at 20 sessions:', '', '| Year | Profit | Average R |', '| --- | --- | --- |']
    for row in f['par']['years']:
        out.append(f'| {row["year"]} | {_p1(row["profit"])} | {_r(row["averageR"])} |')
    out.append('')

    methods = f['methods']
    out += ['## 3. The methods', '', 'Log loss: lower is better. Three equal chances give 1.0986.', '',
            '| Method | ' + ' | '.join(f'{h} sessions' for h in (5, 10, 20, 40, 60)) + ' |',
            '| --- | --- | --- | --- | --- | --- |']
    for m, losses in methods['logLoss'].items():
        out.append(f'| {LABEL_NAMES[m]} | ' + ' | '.join(f'{v:.4f}' for v in losses.values()) + ' |')
    out += ['', 'The three tests at 20 sessions. A method needs all three.', '',
            '| Method | Lower log loss than every simpler method | Top 10 range above 0 | Every tenth within 3 points |',
            '| --- | --- | --- | --- |']
    for m in CANDIDATE_ORDER[::-1]:
        p = methods['passes'][m]
        out.append(f'| {LABEL_NAMES[m]} | {_yes(p["lossLower"])} | {_yes(p["topTen"])} | {_yes(p["calibrated"])} |')
    held = methods['holdout']
    candidates = ', '.join(held['candidates']) or 'none'
    out += ['', f'2026 was looked at once, on {held["date"]}. Candidates: {candidates}. Log loss at 20 sessions in 2026:', '']
    out += ['| Method | Log loss |', '| --- | --- |']
    for m, v in held['logLoss'].items():
        out.append(f'| {LABEL_NAMES[m]} | {v:.4f} |')
    out.append('')

    out += ['## 4. The setups', '', 'Profit rate at 20 sessions on all signal days the model was trained on. '
            f'A setup is pulled towards par by n ÷ (n + {PULL:,}).', '',
            '| Setup | n | Own rate | After the pull | 95% range |', '| --- | --- | --- | --- | --- |']
    for s in f['setups']:
        out.append(f'| {s["name"]} | {s["n"]:,} | {_p1(s["own"])} | {_p1(s["pulled"])} | '
                   f'{_p1(s["low"])} to {_p1(s["high"])} |')
    out.append('')

    out += ['## 5. Calibration', '', f'Method {f["method"]}, 20 sessions, all predictions of {years} in ten groups '
            'of equal size. Predicted is the chance of a profit, actual what happened.', '',
            '| Tenth | Trades | Predicted | Actual |', '| --- | --- | --- | --- |']
    for n, (count, predicted, actual) in enumerate(f['calibration'], start=1):
        out.append(f'| {n} | {count:,} | {_p1(predicted)} | {_p1(actual)} |')
    out.append('')

    out += ['## 6. Results at every cost', '', f'20 sessions, {years}, method {f["method"]}. '
            'The ranking is made again at each cost. Par is every stock of the day, the top 10 the ten with the '
            'highest chance of a profit after that cost. The range is for the top 10 average R.', '',
            '| Cost per side | Par profit | Par average R | Top 10 profit | Top 10 average R | 95% range |',
            '| --- | --- | --- | --- | --- | --- |']
    for c in f['costs']:
        out.append(f'| {c["cost"]:.2f}% | {_p1(c["parProfit"])} | {_r(c["parR"])} | {_p1(c["topProfit"])} | '
                   f'{_r(c["topR"])} | {_r(c["topLow"])} to {_r(c["topHigh"])} |')
    out += ['', f'The highest cost that still makes money, with the ranking at {cost}: '
            f'par {f["breakEven"]["par"]:.2f}% per side, top 10 {f["breakEven"]["top"]:.2f}% per side.', '']

    exits = f['exits']
    out += ['## 7. Other exits, gaps and updated chances', '',
            'Profit rate and average R after costs. The difference is per trade, against swing-v1.', '',
            '| Sessions | Exit | Profit | Average R | Difference | 95% range |', '| --- | --- | --- | --- | --- | --- |']
    for hold, rows in exits['holds'].items():
        for name in ('swing-v1', 'entry_stop', 'trail'):
            row = rows[name]
            diff = f'{_r(row["difference"])} | {_r(row["range"][0])} to {_r(row["range"][1])}' if 'difference' in row else ' | '
            out.append(f'| {hold} | {name} | {_p1(row["profit"])} | {_r(row["averageR"])} | {diff} |')
    better = [name for name in ('entry_stop', 'trail') if exits[name]]
    out += ['', f'Clearly better: {", ".join(better) or "neither"}. The rule stays swing-v1 either way.']
    for hold, rows in exits['holds'].items():
        out.append(f'At {hold} sessions, {_pct(rows["gapShare"])} of the stop exits were more than half an ATR '
                   'below the stop.')
    replay = f['replay']
    out += ['', f'Updated chances for open trades: {replay["checks"]:,} trades still open after 5, 10 or 15 sessions, '
            f'{replay["from"]} to {replay["to"]}, each replayed {replay["runs"]} times.', '',
            '| Tenth | Trades | Predicted | Actual |', '| --- | --- | --- | --- |']
    for n, (count, predicted, actual) in enumerate(replay['tenths'], start=1):
        out.append(f'| {n} | {count:,} | {_p1(predicted)} | {_p1(actual)} |')
    out += ['', 'Every tenth was within 5 points.' if replay['withinFivePoints'] else
            'Some tenths were more than 5 points off. Kul decides whether the app shows updated chances.', '']

    out += ['## 8. What this cannot say', '',
            "Today's 500 members are used for all years, so companies that failed or left the index are missing, "
            'and real results would be somewhat worse.',
            'Dividends are ignored.',
            '2026 was partly known when the rules were written.',
            'Taxes on profit are not included.', '']

    rep = f['repeat']
    out += ['## 9. How to repeat it', '',
            f'- Prices as of {rep["asOf"]}, fingerprint `{rep["fingerprint"]}`',
            f'- Config key `{rep["key"]}`',
            '- Packages: ' + ', '.join(f'{name} {version}' for name, version in rep['packages'].items()),
            f'- Model trained to {f["trainedTo"]}',
            f'- Next training at the earliest on {rep["nextTraining"]}, after a new download, with `npm run research -- --retrain`',
            '']
    return '\n'.join(out)


def backtest(f: dict) -> dict:
    """What the app shows in Task 8.2. Never the names avgR or timeQ."""
    return {'from': f['years'][0], 'to': f['years'][1], 'costPerSide': f['costPerSide'],
            'rows': [{k: row[k] for k in ('hold', 'trades', 'predicted', 'actual', 'par', 'averageR')}
                     for row in f['backtest']]}


def run(folder: Path, model_dir: Path, cases_file: Path, *, retrain: bool = False,
        exits_result: dict | None = None, replay_result: dict | None = None) -> int:
    manifest = json.loads((folder / 'manifest.json').read_text())
    key = config_key(manifest)
    holdout_file = model_dir / 'holdout-2026.json'
    data = _dataset(folder, manifest)
    sessions = load_sessions(folder)
    results = walkforward.run(data, sessions)
    if retrain:
        kept = json.loads((model_dir / 'model.json').read_text())
        method, beats_par = kept['method'], kept['beatsPar']
        holdout = json.loads(holdout_file.read_text())
    else:
        candidates = [m for m in CANDIDATE_ORDER if all(passes(m, results).values())]
        token = open_holdout(holdout_file, key, candidates)
        holdout = json.loads(holdout_file.read_text())
        holdout['logLoss'] = holdout_losses(data, sessions, sorted({'A', 'B', *candidates}), token)
        write_json(holdout_file, holdout)
        method, beats_par = choose(results, holdout)
    model = model_json(data, method, beats_par, sessions=sessions)
    c_model = model if method == 'C' else model_json(data, 'C', False, sessions=sessions)
    if exits_result is None:
        from research import exits
        exits_result = exits.measure(folder)
    if replay_result is None:
        from research import check_replay
        replay_result = check_replay.measure(folder)
    facts = compute(data, sessions, manifest, key, method, beats_par, holdout, results, model,
                    exits_result, replay_result)
    write_json(model_dir / 'model.json', model)
    write_json(cases_file, score_cases(data, c_model))
    write_json(model_dir / 'backtest.json', backtest(facts))
    (model_dir / 'REPORT.md').write_text(render(facts))
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description='Runs the research and writes the report.')
    parser.add_argument('--retrain', action='store_true', help='fit the chosen method again on a new download')
    args = parser.parse_args(argv)
    code = run(FOLDER, MODEL_DIR, CASES_FILE, retrain=args.retrain)
    print(f'wrote {MODEL_DIR / "REPORT.md"}')
    return code


if __name__ == '__main__':
    sys.exit(main())
