# Above Par: what the test found

Signal days 2020 to 2025, each year predicted by a model trained only on trades that had ended before it. Costs are 0.15% per side unless a table says otherwise. R is the distance from the fill to the stop, two ATR. A trade makes a profit when it ends above its costs.

## 1. The answer

Nothing beat par. The app will show chances close to par.
At 20 sessions the top 10 of method B made 0.023R more per trade than that day's average stock, but the 95% range, -0.003R to 0.049R, includes 0, and its chances were up to 14 points off in a tenth (section 5).
The top 10 still made money up to a cost of 0.60% per side, at 20 sessions. The average stock did up to 0.41%.
From 0.25% per side, the 95% range of the top 10 includes a loss (section 6).

## 2. Par

All stocks, signal days 2020 to 2025, costs 0.15% per side.

| Sessions | Target | Stop | Last day | Profit | Average R |
| --- | --- | --- | --- | --- | --- |
| 5 | 8.5% | 13.8% | 77.6% | 46.9% | -0.009 |
| 10 | 20.0% | 27.0% | 52.9% | 48.4% | +0.033 |
| 20 | 34.4% | 40.1% | 25.5% | 48.6% | +0.083 |
| 40 | 44.6% | 47.8% | 7.6% | 49.0% | +0.130 |
| 60 | 47.4% | 49.8% | 2.7% | 49.1% | +0.143 |

Each year, at 20 sessions:

| Year | Profit | Average R |
| --- | --- | --- |
| 2020 | 53.8% | +0.217 |
| 2021 | 51.6% | +0.166 |
| 2022 | 44.7% | -0.011 |
| 2023 | 57.0% | +0.276 |
| 2024 | 44.3% | -0.018 |
| 2025 | 42.0% | -0.086 |

## 3. The methods

Log loss: lower is better. Three equal chances give 1.0986.

| Method | 5 sessions | 10 sessions | 20 sessions | 40 sessions | 60 sessions |
| --- | --- | --- | --- | --- | --- |
| par (A) | 0.6820 | 1.0169 | 1.0894 | 0.9203 | 0.8130 |
| setups (B) | 0.6813 | 1.0161 | 1.0886 | 0.9197 | 0.8126 |
| regression (C) | 0.6774 | 1.0111 | 1.0785 | 0.9128 | 0.8234 |

The three tests at 20 sessions. A method needs all three.

| Method | Lower log loss than every simpler method | Top 10 range above 0 | Every tenth within 3 points |
| --- | --- | --- | --- |
| setups (B) | yes | no | no |
| regression (C) | yes | no | no |

2026 was looked at once, on 2026-12-27. Candidates: none. Log loss at 20 sessions in 2026:

| Method | Log loss |
| --- | --- |
| par (A) | 1.0603 |
| setups (B) | 1.0607 |

## 4. The setups

Profit rate at 20 sessions on all signal days the model was trained on. A setup is pulled towards par by n ÷ (n + 5,000).

| Setup | n | Own rate | After the pull | 95% range |
| --- | --- | --- | --- | --- |
| breakout_20d | 54,443 | 46.6% | 46.6% | 43.4% to 49.7% |
| bull_flag | 18,689 | 47.2% | 47.0% | 43.4% to 50.7% |
| oversold | 10,497 | 47.1% | 46.8% | 42.7% to 51.6% |
| oversold_bounce | 14,314 | 48.1% | 47.6% | 44.0% to 52.8% |
| reclaim_ma20 | 49,438 | 47.7% | 47.6% | 44.4% to 51.1% |

## 5. Calibration

Method B, 20 sessions, all predictions of 2020 to 2025 in ten groups of equal size. Predicted is the chance of a profit, actual what happened.

| Tenth | Trades | Predicted | Actual |
| --- | --- | --- | --- |
| 1 | 58,311 | 40.6% | 54.4% |
| 2 | 58,311 | 43.2% | 51.5% |
| 3 | 58,310 | 45.6% | 52.4% |
| 4 | 58,310 | 46.4% | 50.8% |
| 5 | 58,310 | 46.8% | 49.9% |
| 6 | 58,310 | 47.1% | 51.7% |
| 7 | 58,310 | 47.6% | 42.7% |
| 8 | 58,310 | 48.1% | 41.6% |
| 9 | 58,310 | 48.3% | 43.8% |
| 10 | 58,310 | 48.8% | 47.6% |

## 6. Results at every cost

20 sessions, 2020 to 2025, method B. The ranking is made again at each cost. Par is every stock of the day, the top 10 the ten with the highest chance of a profit after that cost. The range is for the top 10 average R.

| Cost per side | Par profit | Par average R | Top 10 profit | Top 10 average R | 95% range |
| --- | --- | --- | --- | --- | --- |
| 0.00% | 49.3% | +0.131 | 49.7% | +0.150 | +0.055 to +0.244 |
| 0.05% | 49.1% | +0.115 | 49.8% | +0.139 | +0.048 to +0.234 |
| 0.10% | 48.9% | +0.099 | 49.7% | +0.128 | +0.037 to +0.221 |
| 0.15% | 48.6% | +0.083 | 49.3% | +0.114 | +0.022 to +0.206 |
| 0.20% | 48.4% | +0.068 | 49.2% | +0.103 | +0.014 to +0.197 |
| 0.25% | 48.1% | +0.052 | 48.9% | +0.090 | -0.000 to +0.183 |
| 0.30% | 47.9% | +0.036 | 48.6% | +0.077 | -0.014 to +0.170 |
| 0.35% | 47.7% | +0.020 | 48.3% | +0.068 | -0.022 to +0.156 |
| 0.40% | 47.4% | +0.004 | 48.0% | +0.058 | -0.031 to +0.146 |
| 0.45% | 47.2% | -0.012 | 47.7% | +0.046 | -0.043 to +0.134 |
| 0.50% | 47.0% | -0.028 | 47.2% | +0.035 | -0.054 to +0.123 |
| 0.55% | 46.8% | -0.043 | 47.0% | +0.025 | -0.062 to +0.113 |
| 0.60% | 46.5% | -0.059 | 46.9% | +0.019 | -0.070 to +0.108 |
| 0.65% | 46.3% | -0.075 | 46.7% | +0.013 | -0.072 to +0.101 |
| 0.70% | 46.1% | -0.091 | 46.4% | +0.005 | -0.081 to +0.092 |
| 0.75% | 45.8% | -0.107 | 46.3% | -0.000 | -0.086 to +0.086 |

The highest cost that still makes money, with the ranking at 0.15%: par 0.41% per side, top 10 0.60% per side.

## 7. Other exits, gaps and updated chances

Profit rate and average R after costs. The difference is per trade, against swing-v1.

| Sessions | Exit | Profit | Average R | Difference | 95% range |
| --- | --- | --- | --- | --- | --- |
| 20 | swing-v1 | 48.6% | +0.083 |  |  |
| 20 | entry_stop | 43.3% | +0.073 | -0.011 | -0.018 to -0.004 |
| 20 | trail | 42.6% | +0.060 | -0.023 | -0.038 to -0.008 |
| 40 | swing-v1 | 49.0% | +0.130 |  |  |
| 40 | entry_stop | 41.9% | +0.104 | -0.026 | -0.038 to -0.014 |
| 40 | trail | 41.1% | +0.078 | -0.052 | -0.077 to -0.028 |

Clearly better: neither. The rule stays swing-v1 either way.
At 20 sessions, 4% of the stop exits were more than half an ATR below the stop.
At 40 sessions, 4% of the stop exits were more than half an ATR below the stop.

Updated chances for open trades: 17,376 trades still open after 5, 10 or 15 sessions, 2020 to 2025, each replayed 500 times.

| Tenth | Trades | Predicted | Actual |
| --- | --- | --- | --- |
| 1 | 1,738 | 13.3% | 16.9% |
| 2 | 1,738 | 25.0% | 28.5% |
| 3 | 1,738 | 33.3% | 36.8% |
| 4 | 1,738 | 40.5% | 43.8% |
| 5 | 1,738 | 47.3% | 52.6% |
| 6 | 1,738 | 54.1% | 59.9% |
| 7 | 1,737 | 61.4% | 69.7% |
| 8 | 1,737 | 69.1% | 74.6% |
| 9 | 1,737 | 78.4% | 86.0% |
| 10 | 1,737 | 90.5% | 92.3% |

Some tenths were more than 5 points off. Kul decides whether the app shows updated chances.

## 8. What this cannot say

Today's 500 members are used for all years, so companies that failed or left the index are missing, and real results would be somewhat worse.
Dividends are ignored.
2026 was partly known when the rules were written.
Taxes on profit are not included.

## 9. How to repeat it

- Prices as of 2026-12-24, fingerprint `6f93bc434e8046d9277b23c6bbbe7f61da64c8a2f2a948d9b84d00e08eba1ad6`
- Config key `922105533f32cd35effa86ea4b95187805bf1b0d286c68e01ba6e725693eeb87`
- Packages: python 3.13.16, numpy 2.5.5, scipy 1.18.1, scikit-learn 1.10.0
- Model trained to 2026-11-26
- Next training at the earliest on 2027-03-24, after a new download, with `npm run research -- --retrain`
