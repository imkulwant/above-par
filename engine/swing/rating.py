"""Four grades and an overall grade, A to E, each against comparable companies.
See "The rating" in docs/PLAN.md. A grade describes the company. It never
changes a chance, a rank or a plan."""

from collections import defaultdict
from collections.abc import Mapping, Sequence

# NSE industries that are joined, so that every group has at least 15.
JOINED = {
    'Construction': 'Construction and property',
    'Construction Materials': 'Construction and property',
    'Realty': 'Construction and property',
    'Consumer Durables': 'Consumer goods',
    'Textiles': 'Consumer goods',
    'Services': 'Services, telecom and media',
    'Telecommunication': 'Services, telecom and media',
    'Media Entertainment & Publication': 'Services, telecom and media',
    'Diversified': 'Services, telecom and media',
}
FINANCIAL_INDUSTRY = 'Financial Services'
# engine/data/financials.csv kind -> group, contract kind
FINANCIAL_GROUPS = {
    'lender': ('Lenders', 'lender'),
    'insurer': ('Insurers', 'insurer'),
    'other': ('Other financial companies', 'company'),
}
FINANCIAL = 'Financial companies'
SMALLEST_GROUP = 15
FEWEST_SCORES = 5
OVERALL_NEEDS = 3

LOWER, HIGHER = False, True
# kind -> grade -> (figure, higher is better)
GRADE_FIGURES: dict[str, dict[str, tuple[tuple[str, bool], ...]]] = {
    'company': {
        'price': (('priceToEarnings', LOWER), ('priceToSales', LOWER), ('priceToFreeCashFlow', LOWER)),
        'growth': (
            ('revenueGrowth1y', HIGHER),
            ('revenueGrowth3y', HIGHER),
            ('netIncomeGrowth1y', HIGHER),
            ('netIncomeGrowth3y', HIGHER),
        ),
        'profitability': (('operatingMargin', HIGHER), ('netMargin', HIGHER), ('returnOnEquity', HIGHER)),
        'health': (('debtToEquity', LOWER), ('cashFlowToDebt', HIGHER)),
    },
    'lender': {
        'price': (('priceToEarnings', LOWER), ('priceToBook', LOWER)),
        'growth': (('netIncomeGrowth1y', HIGHER), ('netIncomeGrowth3y', HIGHER), ('equityGrowth1y', HIGHER)),
        'profitability': (('returnOnEquity', HIGHER), ('returnOnAssets', HIGHER)),
        'health': (('equityToAssets', HIGHER),),
    },
    'insurer': {
        'price': (('priceToEarnings', LOWER), ('priceToBook', LOWER)),
        'growth': (('netIncomeGrowth1y', HIGHER), ('netIncomeGrowth3y', HIGHER), ('equityGrowth1y', HIGHER)),
        'profitability': (('returnOnEquity', HIGHER), ('returnOnAssets', HIGHER)),
    },
}
GRADE_NAMES = ('price', 'growth', 'profitability', 'health')
HIGHER_IS_BETTER = {key: higher for kinds in GRADE_FIGURES.values() for grade in kinds.values() for key, higher in grade}
# A grade needs this many figures, except health for lenders.
FEWEST_FIGURES = 2
FEWEST_FIGURES_FOR = {('lender', 'health'): 1}
LETTERS = 'ABCDE'
POINTS = {letter: 4 - index for index, letter in enumerate(LETTERS)}

_LAST, _FIRST = 'last', 'first'


def group_of(symbol: str, industry: str, financials: Mapping[str, str]) -> tuple[str, str] | None:
    """The group a company is compared within, and its kind in the contract.
    None for a financial company that is not in financials.csv yet."""
    if industry == FINANCIAL_INDUSTRY:
        kind = financials.get(symbol)
        return FINANCIAL_GROUPS.get(kind) if kind else None
    return JOINED.get(industry, industry), 'company'


def _is_financial(group: str | None) -> bool:
    return group == FINANCIAL or group in {name for name, _ in FINANCIAL_GROUPS.values()}


def merge_small(rows: Sequence[dict]) -> list[dict]:
    """A financial subgroup under 15 becomes "Financial companies", which is
    compared with all financial companies."""
    counts = defaultdict(int)
    for row in rows:
        counts[row['group']] += 1
    small = {
        name for name, _ in FINANCIAL_GROUPS.values() if 0 < counts[name] < SMALLEST_GROUP
    }
    return [{**row, 'group': FINANCIAL} if row['group'] in small else dict(row) for row in rows]


def ranks(values: Mapping[str, float], higher_is_better: bool) -> dict[str, float]:
    """0 to 100, the best is 100: 100 × (worse + half of the other equal ones) ÷ (n − 1)."""
    if len(values) == 1:
        return {symbol: 50.0 for symbol in values}
    result = {}
    for symbol, value in values.items():
        worse = sum(1 for other in values.values() if (other < value if higher_is_better else other > value))
        equal = sum(1 for other in values.values() if other == value) - 1
        result[symbol] = 100 * (worse + equal / 2) / (len(values) - 1)
    return result


def fifths(scores: Mapping[str, float]) -> dict[str, str]:
    """A for the best fifth to E for the weakest. Equal scores share the
    better grade. Fewer than 5 scores give no grades."""
    if len(scores) < FEWEST_SCORES:
        return {}
    count = len(scores)
    return {
        symbol: LETTERS[5 * sum(1 for other in scores.values() if other > score) // count]
        for symbol, score in scores.items()
    }


def _entry(figures: Mapping[str, dict], key: str) -> float | str | None:
    """The value to rank, _LAST or _FIRST for a fixed place, or None to leave out."""
    figure = figures.get(key, {})
    if 'value' in figure:
        return figure['value']
    missing = figure.get('missing')
    if key == 'priceToEarnings' and missing == 'noProfit':
        return _LAST  # a loss ranks behind the most expensive profit
    if key in ('revenueGrowth3y', 'netIncomeGrowth3y') and missing == 'noProfit':
        return _LAST  # grew into a loss
    if key == 'priceToFreeCashFlow' and figures.get('freeCashFlow', {}).get('value', 1) <= 0:
        return _LAST
    if key == 'debtToEquity' and missing == 'negativeEquity':
        return _LAST
    if key == 'cashFlowToDebt' and figures.get('debt', {}).get('value') == 0:
        return _FIRST  # nothing to pay back
    return None


def rank_figure(rows: Sequence[dict], key: str) -> dict[str, float]:
    """The rank of one figure among the rows that have it."""
    higher = HIGHER_IS_BETTER[key]
    best, worst = (float('inf'), float('-inf')) if higher else (float('-inf'), float('inf'))
    entries = {row['symbol']: _entry(row['figures'], key) for row in rows}
    values = {
        symbol: worst if entry == _LAST else best if entry == _FIRST else entry
        for symbol, entry in entries.items()
        if entry is not None
    }
    result = ranks(values, higher)
    for symbol, entry in entries.items():
        if entry == _LAST:
            result[symbol] = 0.0
        elif entry == _FIRST:
            result[symbol] = 100.0
    return result


def _grades_within(pool: Sequence[dict]) -> dict[str, dict[str, str]]:
    keys = sorted(HIGHER_IS_BETTER)
    figure_ranks = {key: rank_figure(pool, key) for key in keys}
    grades: dict[str, dict[str, str]] = {row['symbol']: {} for row in pool}
    for grade in GRADE_NAMES:
        scores = {}
        for row in pool:
            figures = GRADE_FIGURES[row['kind']].get(grade, ())
            found = [figure_ranks[key][row['symbol']] for key, _ in figures if row['symbol'] in figure_ranks[key]]
            needed = FEWEST_FIGURES_FOR.get((row['kind'], grade), FEWEST_FIGURES)
            if figures and len(found) >= needed:
                scores[row['symbol']] = sum(found) / len(found)
        for symbol, letter in fifths(scores).items():
            grades[symbol][grade] = letter
    averages = {
        symbol: sum(POINTS[letter] for letter in given.values()) / len(given)
        for symbol, given in grades.items()
        if len(given) >= OVERALL_NEEDS
    }
    for symbol, letter in fifths(averages).items():
        grades[symbol]['overall'] = letter
    return grades


def rate(rows: Sequence[dict]) -> dict[str, dict[str, str]]:
    """symbol -> grades, with every grade that has too little data left out.
    A row with no group (a financial company missing from financials.csv)
    gets no grades."""
    rows = merge_small(rows)
    result: dict[str, dict[str, str]] = {row['symbol']: {} for row in rows}
    by_group = defaultdict(list)
    for row in rows:
        if row['group'] is not None:
            by_group[row['group']].append(row)
    for group, members in by_group.items():
        pool = [row for row in rows if _is_financial(row['group'])] if group == FINANCIAL else members
        within = _grades_within(pool)
        for row in members:
            result[row['symbol']] = within[row['symbol']]
    return result
