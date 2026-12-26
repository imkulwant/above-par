# Above Par: Product and Implementation Plan

Dec 26, 2026 · for Kul · repo `above-par`

Status: **approved by Kul on 26 Dec 2026.** Nothing is built yet. The step-by-step plan is in [`plans/2026-12-26-above-par.md`](plans/2026-12-26-above-par.md).

## Overview and decisions

Above Par is a personal, installable web app for swing trading Indian stocks. Every trading day it looks at about 500 stocks on the National Stock Exchange of India (NSE) and answers one question for each: *if I buy now and follow this exit plan, what is the chance I make a profit after costs?*

**Par** is the normal chance for any stock on any day. The app looks for the ones above it: "**49%** · par is 47%".

It gives you the plan. **You place every order yourself, at your own broker.**

It reuses the scanning and replay ideas of [day-trader-skill](https://github.com/Jakeschincariol/day-trader-skill) (MIT, by Jake Schincariol) and the app shell of `learn-swedish` and `workout-tracker-pwa`.

Decided with Kul:

| Area | Decision |
| --- | --- |
| Market | **Indian stocks on the NSE only, to begin with.** US stocks come later. |
| Orders | **The app never trades.** It does not connect to a broker, and it never places, changes or cancels an order. |
| Trade style | **Swing trades**, held for days to weeks, always with an exit plan. No day trading. |
| Answer format | **Always percentages.** The app always shows a ranked list and never says "No trade today". |
| App type | **An installable progressive web app on Mac and iPhone from the first phase** |
| Hosting | **GitHub Pages**, at `https://imkulwant.github.io/above-par/` |
| Prices | **Free daily prices**, no account, no key |
| Costs | **Every kind of charge has its own field**, and 0 means it is not charged. Shown as real amounts in rupees and kronor. |
| Holding time | **Configurable**, and it changes the percentages |
| Company page | Facts, valuation and a rating |
| Tools | Portfolio, what-if calculator, watchlist |
| Personal data | **Stored only on the device.** No sync, no account, no server. |
| Users | Only Kul for now |

Decided in this plan, and open to change:

| Area | Decision | Reason |
| --- | --- | --- |
| Which stocks | The Nifty 500, NSE's own list of its 500 leading companies | Official, free, comes with the sector of each company, and includes the Nifty 50 |
| BSE | Not used | Yahoo had only one day of history for two of three BSE listings tried, and the large companies are on the NSE too |
| Gold and silver | Moved to version 2, together with US stocks | "Indian stocks only in the beginning" |
| Direction | Buying only, no short selling | Simpler and safer, and the reused engine works this way |
| Privacy | Data files are encrypted before the first real list goes online | GitHub Pages is public and cannot offer a real login |

## What the numbers say today

Measured on 26 Dec 2026 with throwaway scripts: 496 stocks of the Nifty 500, up to 10 years of daily prices, 929,719 simulated trades, using the trade rule below. ATR is a stock's average daily range. R is the amount risked, so +0.05R means a gain of 5% of the amount risked.

India charges about **0.11% per side** in taxes and exchange fees before any broker commission, plus a small fixed charge per sale. The tables use 0.11% as the minimum unless they say otherwise.

**1. Par is 47%, and the average gain is thin.** Held for up to 20 sessions:

| Total cost per side | Made a profit | Average result |
| --- | --- | --- |
| 0% | 47.3% | +0.086R |
| **0.11%, the minimum** | **46.8%** | **+0.051R** |
| 0.25% | 46.1% | +0.007R |
| 0.50% | 44.9% | −0.072R |

The average reaches zero at **0.27% per side**. Even at the minimum cost, the 95% range is −0.03R to +0.13R, so the average gain is not certain.

**2. Short holds lose, longer holds do better.** At the minimum cost:

| Held for up to | Made a profit | Ended on the last day | Average result | Reaches zero at |
| --- | --- | --- | --- | --- |
| 5 sessions | 46.2% | 78.0% | **−0.016R** | 0.06% per side |
| 10 | 47.1% | 53.4% | +0.013R | 0.15% |
| 20 | 46.8% | 26.1% | +0.051R | 0.27% |
| 40 | 46.5% | 7.9% | +0.083R | 0.37% |
| 60 | 46.4% | 2.9% | +0.093R | 0.40% |

**3. One of the scanner's setups beats par, by a little.** At 20 sessions and the minimum cost:

| Bought when | Trades | Made a profit | Average result | Against par, 95% range |
| --- | --- | --- | --- | --- |
| **Any day (par)** | 929,719 | **46.8%** | **+0.051R** | |
| **Reclaimed 20-day average** | 53,353 | **48.2%** | **+0.090R** | **+0.02R to +0.06R** |
| Oversold bounce | 14,853 | 48.5% | +0.073R | −0.05R to +0.10R |
| Bull flag | 20,250 | 47.5% | +0.068R | −0.03R to +0.06R |
| 20-day breakout | 59,131 | 46.7% | +0.044R | −0.05R to +0.03R |
| Oversold | 10,870 | 47.0% | +0.039R | −0.10R to +0.07R |

"Reclaimed 20-day average" had a higher profit rate than par in every year from 2017 to 2026, by 0.2 to 3.8 points. That is a useful lead, not proof: it is the best of five setups, tested on the same data that found it, and in 2025 its average result was slightly below par. A setup counts only on the first day it appears.

**4. The market matters more than the pick.** Par itself went from 37.1% in 2018 to 57.2% in 2023. In 2025 and 2026 the average trade lost 0.07R and 0.09R. (The test runs from March 2017 to September 2026.)

**Limits of these tests.** The list is today's Nifty 500, so companies that failed or shrank are missing and real results should be worse (survivorship bias). Only about 350 of the stocks have more than nine years of prices. Ten known price errors from company actions were cut out, but smaller ones remain. Phase 3 replaces all of these figures.

**What this means for the app**

1. Every chance is shown next to par.
2. The expected advantage is small: a point or two of chance, not ten. Phase 3 looks for more before the main screens are built, and it ends with a decision.
3. Real costs are part of every number. A broker that adds 0.16% per side removes the average gain at the default holding time.
4. **Small orders can lose the whole gain.** With the non-resident commission in "Costs", an order of ₹25,000 costs 0.38% per side, which is more than the 0.27% limit.

## Features

**Version 1**

| Area | What it does |
| --- | --- |
| Today | Ranked list with chance of profit after your costs, for your holding time |
| Search | The same answer for any stock in the Nifty 500 |
| Trade plan | Highest price to pay, stop, target, last exit date, shares, and cost in rupees and kronor |
| What-if | Change amount, holding time or costs, and see the chance, the cost and the result |
| Watchlist | Starred stocks, their chance, and the change since yesterday |
| My trades | Paper or real, entered by you, with Hold or Exit advice each day and updated chances |
| Portfolio | Everything you own, including long-term holdings |
| Company | Market value, number of shares, valuation, growth, margins, debt, and grades A to E |
| Market | Nifty 50, SEK/INR, and the share of stocks in a rising trend |
| Results calendar | Announced result dates for stocks you own or watch |
| Track record | The daily top 10 for each holding time, scored against what really happened |
| Notes and export | A note on each trade, CSV export, backup and restore |

**Version 2: US stocks, gold and silver.** See "Kept for version 2".

**Later, each needing its own decision**

- Phone notifications when a stop or target is reached. GitHub Pages cannot send them, so this needs a small server.
- Comparing stocks side by side, and insider trades.
- Accounts for other people. This needs a server, a licensed data source and a legal check, because giving trade recommendations to others can be regulated.
- Swedish stocks.

**Not planned:** orders sent to a broker, crypto, day trading, live prices, options and futures, short selling, margin, AI chat, social features.

## How it works

```text
        every trading day, after the NSE close (from 17:17 in India)
Yahoo ──► engine ──► encrypted ──► GitHub ──► the app ──► you order
 NSE  ──► (Python)   data files    Pages      (Mac, iPhone)  at your broker
```

| Responsibility | Where it runs |
| --- | --- |
| Downloading prices, computing chances, publishing and scoring plans | Engine, in GitHub Actions |
| Testing which inputs predict anything | Research scripts, on the Mac only, run by hand |
| Unlocking, ranking, costs, sizing, what-if, trades, portfolio, backup | The app, on the device |
| Account size, costs, trades, holdings, watchlist | The device's own storage, never in the data files |

A browser cannot read Yahoo directly, because Yahoo sends no CORS header. The app therefore only reads data files from its own site.

**The times.** The NSE is open from 09:15 to 15:30 in India. That is **04:45 to 11:00 in Stockholm in winter and 05:45 to 12:00 in summer**, because India does not change its clocks. The engine runs at 17:17 Indian time (12:47 or 13:47 in Stockholm) and again at 20:17. You then have the afternoon and evening to place an order for the next morning. The app always calculates the time.

## Placing the orders yourself

The app never places, changes or cancels an order and never connects to a broker. It shows what to enter, and you tell it what happened. Times are Stockholm time in winter. Add one hour in summer.

| When | You do | The app shows |
| --- | --- | --- |
| **Day before, 13:00 to 20:30** | Place a buy order as an after-market order: delivery, limit, for the next session | Shares and highest price to pay |
| **Entry day, after 11:00** | Check whether it was bought. Enter the real price, shares and charges. | "Bought?" with Yes, Partly and No |
| **After session 2 closes** | Set stop and target as one standing sell order (GTT with OCO), for the number of shares you actually got | `set_exits`: stop, target, last exit date |
| **Every trading day after 13:00** | Open Trades | Hold or Exit, and why |
| **Last session** | Sell before 11:00, as late as is practical, and remove the standing order | `exit_time` |

The market is open from 04:45 to 11:00, so nothing here needs an early morning. The tested rule sells at the close of the last session, so selling shortly before 11:00 comes closest.

**Things to know**

- **After-market orders.** At Zerodha the window is 11:30 to 04:28, but it is closed from 20:30 to 01:00 for maintenance. The next day's price limits are loaded at 12:30, so order after that. Other brokers have other hours.
- **The stop cannot be attached in advance.** Zerodha does not accept a stop or target together with an after-market buy order, so it is a separate step after the purchase.
- **The first two sessions have no working stop.** Bought shares arrive the next trading day, and some non-resident accounts may only sell after that. The trade rule therefore counts exits from session 3, and the odds include what happens before that. In the test the price touched the stop in those two sessions in 4% of the trades. If your broker accepts an earlier stop you may set one, but your result can then differ from the tested rule.
- **Standing sell orders need permission.** Without a signed DDPI, Zerodha wants a new authorisation every trading day from 02:30, before the market opens. Sign the DDPI once, or the stop will be rejected.
- **A stop order can trigger and still not sell.** It sends one order when the price is reached. If that is a limit order and the price has jumped past it, it is cancelled in the evening and is not sent again. Choose a market order with price protection if your broker offers it. Otherwise set the limit half an ATR below the stop.
- **Splits, bonus issues and dividends above 2% of the price cancel standing orders.** The app shows `set_exits` again: with rescaled prices after a split or bonus issue, and with the same prices after a dividend.

The hours and order types are Zerodha's, as an example: [after-market orders](https://support.zerodha.com/category/trading-and-markets/charts-and-orders/order/articles/what-is-amo-and-when-can-we-place-it), [standing sell orders](https://support.zerodha.com/category/trading-and-markets/charts-and-orders/gtt/articles/what-is-the-good-till-triggered-gtt-feature).

## The trade rule (specification)

One fixed rule, `swing-v1`, in `engine/swing/trade.py`. All Python code (research, the nightly list, the track record) calls this function. The exit advice on the device is a TypeScript version in `src/domain/advice`, and both must pass the same example files. The percentages are only true for this rule, so changing it means recomputing them.

`C` is the closing price on the signal day. `ATR` is the simple mean of the last 14 true ranges. `H` is the holding time. Prices are rounded to the NSE's price step ("tick"), because a broker refuses anything else.

| Item | Rule |
| --- | --- |
| Stop | `C − 2 × ATR`, rounded to the tick |
| Target | `C + 3 × ATR`, rounded to the tick |
| Highest price to pay (limit) | `C + 0.5 × ATR`, rounded down to the tick |
| Entry | A limit order valid for the next session only. It fills at the open if the open is at or below the limit. Otherwise it fills at the limit if the day's low reaches it. Otherwise the plan is `not_filled`. In the test 99% filled. |
| First sale | **Session 3.** The stop and the target are ignored in sessions 1 and 2. If the price is past one of them when session 3 opens, exit at that open. |
| Last exit | The close of session `H`, counting the entry day as session 1 |
| Stop and target on the same day | Counted as the stop, the cautious choice |
| Gap past the stop or the target | Exit at that day's open, not at the planned price |
| Locked at its daily price limit all day (one single price, with trades) | Neither a purchase nor a sale counts that day. The exit moves to the next day's open. |
| No price for a session | The session still counts towards `H`, but no exit is checked. If it was the last one, exit at the next close. |
| Result in R, before costs | `(exit − entry) ÷ (2 × ATR)` |

| Price | Tick |
| --- | --- |
| Below ₹250 | ₹0.01 |
| ₹250 to ₹1,000 | ₹0.05 |
| Above ₹1,000, to ₹5,000 | ₹0.10 |
| Above ₹5,000, to ₹10,000 | ₹0.50 |
| Above ₹10,000, to ₹20,000 | ₹1 |
| Above ₹20,000 | ₹5 |

Each stock has one tick for all its prices. The NSE reviews it monthly, so the engine works it out from the close at the last month end. Check this against the NSE's circular in Phase 2.

**Holding time** is a setting: 5, 10, **20 (default)**, 40 or 60 sessions, shown as 1, 2, 4, 8 and 12 weeks. The engine computes the chances for all five. Free numbers in between are not offered, because each option needs its own tested chances.

**Example.** Close 1,000.00, ATR 25.00: stop 950.00, target 1,075.00, pay at most 1,012.50. With rounding: close 1,234.50, ATR 31.37 gives stop 1,171.80, target 1,328.60, pay at most 1,250.10.

**Prices.** Use Yahoo's split-adjusted open, high, low and close. Ignore dividends, which slightly understates results. If a stock splits or gives bonus shares during an open trade, rescale the plan by the same ratio.

## Costs (specification)

Settings has a Costs page for NSE stocks. Any field can be overridden on a single trade and in What-if. When US stocks are added, they get their own set of the same fields.

| Setting | Field on the screen |
| --- | --- |
| `feePct` | Commission, % of the amount |
| `feeFixed` | Fixed commission per order |
| `feePerShare` | Commission per share |
| `feeMin` | Lowest commission per order |
| `feeMax` | Highest commission per order. 0 means no upper limit. |
| `feeTaxPct` | Tax on the commission, % (GST in India) |
| `buyPct` | Taxes and charges when buying, % of the amount |
| `sellPct` | Taxes and charges when selling, % of the amount |
| `sellFixed` | Fixed charge per sale (the DP charge in India) |
| `fxPct` | Currency exchange, % each way. 0 if the money stays in rupees between trades. |
| `spreadPct` | Spread, % each way: the gap between the price you see and the price you get |
| `holdPct` | Custody fee, % per year |
| `feeCurrency` | Currency of `feeFixed`, `feePerShare`, `feeMin` and `feeMax`: the trade's own, or SEK. `sellFixed` is always in the trade's own. |

**Rules for the fields**

- All fields are visible. **Enter 0 for anything your broker does not charge.**
- Nothing is filled in beforehand and an empty field is not accepted, because a wrong guess would make every chance wrong. One button sets all empty fields to 0.
- A second button, **"Fill in India's standard charges"**, fills the four fields below and shows the date they were checked. You can change them. It never touches the commission fields.
- Accept decimals with a comma or a point, up to 4 decimals. Refuse negative numbers, percentages above 10 (above 30 for `feeTaxPct`), and a highest commission that is above 0 but below the lowest.
- When you close a trade, you can type what the broker really charged. That replaces the calculated cost.
- Income tax and yearly account fees are not included, and the page says so.

**India's standard charges for shares held overnight**, from [Zerodha's charges page](https://zerodha.com/charges/), checked 26 Dec 2026:

| Field | Value | Made up of |
| --- | --- | --- |
| `buyPct` | 0.1187% | Transaction tax (STT) 0.1%, stamp duty 0.015%, NSE charge 0.00307%, SEBI charge 0.0001%, and 18% GST on the last two |
| `sellPct` | 0.1037% | The same without stamp duty |
| `sellFixed` | ₹15.34 | DP charge per stock sold, GST included. Part of it is the broker's own, so check it. |
| `feeTaxPct` | 18% | GST on the commission |

```text
commission(amount) = feePct × amount + feeFixed + feePerShare × shares,
                     raised to feeMin, then lowered to feeMax if feeMax > 0,
                     then × (1 + feeTaxPct)
side(amount)       = commission(amount) + (fxPct + spreadPct) × amount
buyCost            = side(buy amount) + buyPct × buy amount
sellCost(amount)   = side(amount) + sellPct × amount + sellFixed
custody            = holdPct × buy amount × (H × 7 ÷ 5) ÷ 365        full holding time, to be cautious
costR              = (buyCost + sellCost(buy amount) + custody) ÷ (shares × 2 × ATR)
```

Fixed amounts entered in SEK are converted with the latest rate, `SEKINR=X`.

**Shown on every plan:** cost to buy, cost to sell, custody if any, the total in rupees and in kronor, and the **break-even price**, rounded up to the next price step, which is the price the stock must reach before you earn anything.

**Examples, also used as tests.** Close 1,000.00 and ATR 25.00 give a stop of 950.00, a target of 1,075.00 and a highest price of 1,012.50. Bought: 50 shares for ₹50,625. One krona is ₹8.832.

| | Resident account, no commission | Non-resident account (NRI, non-PIS) |
| --- | --- | --- |
| Commission | 0 | 0.5%, at most ₹50 |
| Other fields | India's standard charges, the rest 0 | India's standard charges, exchange 0.25%, spread 0.05%, the rest 0 |
| Cost to buy | ₹60.09 | ₹270.97 |
| Cost to sell | ₹67.84 | ₹278.71 |
| Total cost | ₹127.93, or 14 kr | ₹549.68, or 62 kr |
| `costR` | 0.051 | 0.220 |
| Break-even | 1,015.10 | 1,023.60 |
| Gain at the target, after costs | ₹2,993.83 | ₹2,562.70 |
| Loss at the stop, after costs | ₹3,249.69 | ₹3,662.06 |

The two commission figures are Zerodha's published ones. The exchange rate charge and the spread are only examples.

More tests, changing one thing in the resident example (total ₹127.93):

| Change | Total cost |
| --- | --- |
| `feeFixed` 10 | ₹151.53 |
| `feeFixed` 5, in SEK | ₹232.15 |
| `feePerShare` 0.20 | ₹151.53 |
| `feePct` 0.1 | ₹247.41 |
| `feePct` 0.1 and `feeMin` 100 | ₹363.93 |
| `holdPct` 0.3 | ₹139.58 |
| Every field 0 | ₹0.00, and break-even is the price paid |

**Small orders cost much more.** Total cost per side, before currency exchange and spread, which add their full percentage on top:

| Order size | Resident, no commission | NRI, non-PIS |
| --- | --- | --- |
| ₹10,000 | 0.19% | 0.78% |
| ₹25,000 | 0.14% | 0.38% |
| ₹50,000 | 0.13% | 0.24% |
| ₹100,000 | 0.12% | 0.18% |

At the default holding time the average trade stops making money at 0.27% per side, so order size matters as much as the choice of stock.

## The percentages (specification)

For each stock and each holding time, the engine publishes figures **before costs**. The device then applies your costs, so changing one updates everything at once.

| Published | Meaning |
| --- | --- |
| `target`, `stop`, `time` | Chance of ending at the target, at the stop, or on the last day. They add up to 100%. |
| `timeQ` | 11 points describing how trades that end on the last day turn out, in R |
| `avgR` | Average result before costs |
| `se` | Uncertainty of the chance of profit |

| Computed on the device | How |
| --- | --- |
| **Chance of profit** | `target` + `time` × share of last-day results above `costR` |
| Average result | `avgR − costR`, shown in R, rupees and kronor |
| Range | Chance ± 1.64 × `se`, shown as "between 45% and 51%" |
| Par | The same formula with the odds of the average stock and the `costR` of the plan beside it, so only the odds differ |

**Rules for showing them**

1. No chance appears without par beside it.
2. The list is sorted by chance of profit, then by average result.
3. A stock is marked **above par** only when its whole range is above par.
4. If the method did not beat par in testing, Today says so in one line: "These chances are close to par. Treat the order as a rough ranking."
5. If the average result after your costs is negative, the plan says so: "At your costs, trades like this lose 0.05R on average."
6. Never use "safe", "sure", "guaranteed" or "winner".

### How they are computed

Methods are tried simplest first. A more complex one is used only if it wins on data it was not trained on.

| Method | What it does |
| --- | --- |
| A. Par | Every stock gets the historical average. This is the bar to beat. |
| B. By setup | The average for the setups a stock matches, pulled towards par when there are few examples |
| C. Regression on prices | Multinomial logistic regression on the price inputs below |

**Inputs for C**, all known at the signal day's close: the five setup flags (set only on the first day a setup appears, as in method B), RSI(14), 20-session and 120-session return, distance from the 50-day and 200-day average in ATRs, ATR as a percentage of price, volume against its 20-day average, the Nifty 50 above or below its 200-day average, and the Nifty 50's 20-session return. Add no input after seeing test results.

**The company rating is not an input.** The free source has only about four years of company figures, so its effect cannot be tested over 10 years.

**Testing**

1. Compute the outcome of `swing-v1` for every stock, day and holding time over 10 years.
2. Test year by year from 2020 to 2025: train on everything earlier, leave a gap as long as the holding time so trades do not overlap, then predict the year.
3. Keep 2026 aside. Look at it **once**, after choosing a method. It is not fully unseen: the figures at the top of this plan already include 2026 for par and the five setups. It is unseen for method C.
4. Compute uncertainty by resampling whole months, because stocks move together.

**A method counts as beating par only if all of these hold at the default holding time**

- Its log loss is lower than every simpler method's over 2020 to 2025, and again in 2026.
- The daily top 10 beats that day's average stock in R, with the 95% range above zero.
- In each tenth of its predictions, the predicted and actual profit rates differ by at most 3 points.

If none passes, the app uses method B with `beatsPar: false`, because the list still needs an order, and Today shows the sentence in rule 4 above.

The report also states the highest cost per side at which the top 10 still makes money.

The result is one file, `engine/model/model.json`, with the method, coefficients, par, test results and date. The nightly run only reads it and needs no installed packages. Retrain at most every three months.

## The exit strategy

Every trade has three exits set before buying: a stop, a target and a last day. The app checks them after every session.

| Advice | When | What the app says |
| --- | --- | --- |
| `place_order` | Before the entry session | Buy at ₹1,012.50 or less, delivery, next session only |
| `not_filled` | You answered No, or the price never came down to the limit | Not bought. Do not chase it. |
| `set_exits` | Bought, session 2 has closed, and stop and target are not yet confirmed. Also after a split, a bonus issue or a dividend above 2%. | Set your standing sell order now: stop ₹950.00, target ₹1,075.00, 77 shares |
| `hold` | No exit reached | Hold, day 6 of 20, with updated chances |
| `no_exit_yet` | Sessions 1 and 2 | You cannot sell yet. The stop starts on Tue 12 Jan. |
| `exit_stop` | The low reached the stop, from session 3 | The price reached your stop. Did your broker sell? **Yes:** enter the price. **No:** place a sell order for the next opening now. |
| `exit_target` | The high reached the target, from session 3 | The price reached your target. Did your broker sell? **Yes:** enter the price. **No:** sell at the next opening. |
| `exit_locked` | The stop was reached, but the whole session traded at one single price | There may be no buyers today. Place the sell order again for the next session, and expect a lower price. |
| `exit_time` | The session before the last one | Sell in the next session, before 11:00, and cancel your standing order |
| `earnings_soon` | Announced results within 3 sessions, shown together with `hold` | Decide: sell before the report, or accept a jump past your stop |
| `paused` | The price broke because of a company action | Check the new prices at your broker before doing anything |

- The app cannot see your broker, so every exit asks what really happened. An unanswered question stays at the top of Trades.
- Your own result uses the price you enter. The track record always uses the rule's price, so a missed order does not change it.

**Why session 3.** Accounts differ in when they allow the first sale after buying: some non-resident accounts only after delivery, others the next day. Session 3 is the strictest case found, so the odds hold for every account. Waiting did not hurt in the test: about 0.3 points more trades made a profit than with exits from session 1. It is part of the rule and not a setting, because the odds are only true for one value.

**Updated chances for open trades.** Replay the remaining sessions 2,000 times by drawing from the stock's own last 250 daily bars. This is the skill's Time Machine moved to daily bars. Remove the stock's average daily move first, so last year's trend is not projected forward. Fix the random seed per plan and date. This runs on the device, because only the device knows your trades. The research version in Python checks that the method works, and both must pass the same example files.

**Alternatives to test in Phase 3:** move the stop to the entry price after +1R, or trail the stop 2 ATR below the highest close. Also measure how often a gap goes further than half an ATR past the stop. Keep `swing-v1` unless one is clearly better.

## Position size and what-if

Shares are the largest whole number that keeps all of these true:

1. The loss at the stop, **including fees**, stays within your largest loss per trade, assuming you paid the highest price.
2. The amount stays within your largest position.
3. The amount plus the cost to buy fits your free cash: account size minus the cost of open trades, counted separately for paper and real money.

When you already have the largest number of open trades, the app still shows every chance and plan, with a warning.

| Setting | Default |
| --- | --- |
| Account size | Asked on first use, in INR or SEK |
| Largest loss per trade | 1% of the account |
| Largest position | 25% of the account |
| Most open trades | 5 |

**Example.** Account ₹500,000, so at most ₹5,000 lost per trade and ₹125,000 in one stock. With the plan above:

| Fees | Shares | Amount | Loss at the stop | One share more would lose |
| --- | --- | --- | --- | --- |
| None | 80 | ₹81,000 | ₹5,000.00 | ₹5,062.50 |
| Resident example | **77** | ₹77,962.50 | ₹4,996.24, or 566 kr | ₹5,060.93 |
| NRI example | **68** | ₹68,850 | ₹4,932.41, or 558 kr | ₹5,002.98 |

**If even one share breaks a limit,** show 0 shares, name the limit, and calculate the chance and the cost for one share. For example, one MRF share cost about ₹130,485 on 24 Dec 2026, which is above the ₹125,000 limit.

**Chances and ranking ignore free cash.** They use the shares allowed by rules 1 and 2. Otherwise a fully invested account would make every chance look worse, because fixed charges weigh most on very small orders. The share count on the plan still respects all three rules.

A stop is a plan, not a guarantee. A bad overnight gap can lose more, and the app says so beside the share count.

**What-if** starts from the plan and lets you change the amount, the holding time and the fees. It shows the chance against par, the cost, the break-even price, and what you would gain or lose in rupees and kronor at the target, at the stop, and on average. The stop and target cannot be changed, because the chances are only tested for this rule.

## Company facts and rating

For the Nifty 500, from Yahoo's company figures. Every figure shows the period it covers. Amounts are in crore rupees (1 crore = 10 million).

| Group | Figures | Period |
| --- | --- | --- |
| Size | Market value, number of shares | Latest reported shares × last close |
| Results | Revenue, net income, earnings per share, free cash flow | Last four quarters, or last financial year |
| Growth | Revenue and net income against a year earlier, and per year over three years | Financial years, usually ending 31 March |
| Margins | Gross, operating, net | Last financial year |
| Health | Debt, equity, debt to equity | Latest balance sheet |
| Valuation | Price to earnings, price to sales, price to free cash flow, price to book | Last close against the results above |

**Rules**

- **Use the newer of "last four quarters" and "last financial year"**, by end date. If both are older than 15 months, show "Not available".
- **Revenue is checked first.** Use Yahoo's four-quarter revenue only if it is within 2% of the four quarters added up. Otherwise use the last financial year. Titan's differed by 12%.
- **Margins use the last financial year**, because Yahoo's four-quarter operating income did not match its own quarters for 21 of 43 companies.
- **Growth compares whole years.** Two thirds of the companies tested lack the quarter from a year ago.
- **Earnings per share is calculated:** net income ÷ number of shares. Yahoo does not give it for Indian companies.
- **A split or bonus issue after the report date** also rescales the number of shares. Otherwise market value would be wrong by the same factor.
- **Other currencies are converted.** Infosys reports in US dollars. Convert at the latest `INR=X` rate and say so. Calculate growth and margins in the original currency.
- Companies that lose money show "No profit" instead of a price-to-earnings figure. With negative equity, debt to equity, return on equity and price to book show "Negative equity".
- A missing figure shows "Not available", never a guess.

**The rating.** Four grades and one overall grade, A to E. A is the best fifth of comparable companies, and E is the weakest.

| Grade | Most companies | Lenders and insurers |
| --- | --- | --- |
| Price | Price to earnings, sales and free cash flow. Lower is better. | Price to earnings and price to book |
| Growth | Growth in revenue and in net income | Growth in net income and in equity |
| Profitability | Operating margin, net margin, return on equity | Return on equity, return on assets |
| Health | Debt to equity, and operating cash flow against debt | Equity against assets, for lenders only |

- **How a grade is made:** rank each figure within the group from 0 to 100, take the average, and divide the group into fifths. The overall grade does the same with the average of the grades.
- **Losses:** a company without profit ranks last on price to earnings. Growth from a negative starting figure is left out.
- **Minimum data:** a grade needs two figures, except health for lenders, which has one. The overall grade needs three grades. Otherwise show "Not enough data".
- **Comparable companies** are those in the same industry on NSE's own list. Small industries are joined so that every group has at least 15:

| Group | NSE industries | Companies |
| --- | --- | --- |
| Construction and property | Construction, Construction Materials, Realty | 35 |
| Consumer goods | Consumer Durables, Textiles | 21 |
| Services, telecom and media | Services, Telecommunication, Media, Diversified | 29 |
| All other industries | As on the list | 19 to 98 |

- **The 98 financial companies** are split into lenders, insurers and others in a small hand-checked file, `engine/data/financials.csv`. Neither NSE's list nor Yahoo's figures separate them reliably. A subgroup with fewer than 15 companies is compared with all financial companies. A new company missing from the file gets "Not enough data" until it is added.
- The page always says: "This describes the company. It does not predict the next few weeks."

**The rating does not affect the chance in version 1.** Yahoo gives about five quarters and four years, too little to test over 10 years. Each weekly file is kept with its date, so this can be tested once enough history exists.

**Result dates** come from NSE's calendar of board meetings, which lists dates that companies have announced. Show "Results on 12 Jan" when a date is listed, and "No date announced yet" otherwise. Never estimate a date. `earnings_soon` uses only announced dates.

**Headlines** come from Yahoo's news feed. Coverage is good for the largest companies and thin or empty for smaller ones, so the tab often says "No recent headlines".

## Portfolio

- **Contents:** open trades are included automatically. Long-term holdings are added by hand: name or symbol, number, average price, currency, sector, purchase date and the exchange rate that day.
- **Prices:** updated every trading day for the Nifty 500. For anything else, such as Swedish stocks and funds, you type the price, and its date is shown. Only the rate between rupees and kronor is published, so for other currencies you type the rate too.
- **Shown:** total value in rupees and kronor, profit after costs, the part of the profit that came from the exchange rate, split by sector and by currency, the largest positions, and what you lose in total if every stop is hit. Holdings without a stop are listed separately.
- **Paper and real money are never added together.**

## Data

All of it is free and needs no account and no key.

| Need | Source | Checked 26 Dec 2026 |
| --- | --- | --- |
| Stock list and industry | NSE Indices, [Nifty 500 file](https://www.niftyindices.com/IndexConstituent/ind_nifty500list.csv) | Works, 500 stocks, 20 industries |
| Prices, 2 years (nightly) | Yahoo `v8/finance/chart/<symbol>.NS?range=2y&interval=1d&events=div%7Csplit` | Works. One year is 247 bars and about 7 KB per stock, just short of the 250 the app needs, so it asks for two years. |
| Prices, 10 years (research) | The same with `range=10y` | Works for 499 of 500 stocks. 346 have more than 9 years, and 58 have less than 3. |
| Check and backup | NSE's official daily file, `BhavCopy_NSE_CM_0_0_0_<YYYYMMDD>_F_0000.csv.zip` | Works. One file holds every stock, and it appeared at 16:33 Indian time on each of the last three days. Older files, seen for 2017 to July 2024, are named `cm<DDMMMYYYY>bhav.csv.zip`. |
| Daily price limits | NSE, `equities/sec_list.csv` | Works: 217 stocks without a fixed limit, 267 at 20%, 10 at 10%, 2 at 5% |
| Result dates | NSE `api/event-calendar` | Works, 63 meetings from 28 Dec to mid-February. Needs a named user agent. |
| Company figures (weekly) | Yahoo `fundamentals-timeseries`, per company | Works without a login. 62 of 62 companies had revenue, net income, equity and shares, and 61 had results to 30 Sep 2026. |
| Index | Yahoo `^NSEI` (Nifty 50) | Works, 10 years |
| Exchange rate | Yahoo `SEKINR=X`, rupees for one krona | Works, 10 years. `INRSEK=X` does not exist. |
| Headlines | Yahoo RSS per stock | Works. Many for TCS, one for Dixon, none for CESC and Elecon. |

**Yahoo and the NSE agree.** On 24 Dec 2026 the open, high, low and close were the same in both sources for all 496 stocks compared.

**The stocks:** the Nifty 500, read again every night, only series `EQ` (496 of the 500 today). The other four trade under special rules. A stock joins when it has 200 sessions of prices. A stock that leaves the index stays in `prices` for 65 more sessions, so open trades can finish.

### Calendar

- Holidays come from the NSE's yearly circulars: [2026](https://nsearchives.nseindia.com/content/circulars/CMTR71775.pdf) and [2027](https://nsearchives.nseindia.com/content/circulars/CMTR78111.pdf). 2027 has 251 normal sessions.
- **Holidays can be added late.** 15 Jan 2026 was added three days before, for an election. If there is no price and no NSE file for a day, treat it as a holiday, publish nothing and write it in the log.
- **Full sessions on a weekend count as sessions,** such as Budget Sunday, 1 Feb 2026. They are added to the calendar by hand.
- **The short Diwali session (Muhurat) does not count.** It was on 8 Nov 2026 and will be on 29 Oct 2027. The engine drops its prices, because Yahoo has them wrong for some years. A stop order at your broker can still be filled then.
- **Next year's holidays** are normally published in December. Until then, assume every weekday is a session and mark dates in the new year as provisional. A test fails when fewer than 10 official sessions remain.

### False, missing and broken prices

| Problem | Seen | Rule |
| --- | --- | --- |
| A day filled with one single price and no trades | 1,538 bars in 10 years, two thirds of them on three dates | Counts as missing |
| A whole session missing at Yahoo | 18 Mar 2025 for nearly all stocks, and 1 Feb 2026 for all | Take that day from the NSE file, divided by any later split |
| Yahoo and the NSE differ by more than 0.5% on the signal day | None on 24 Dec | Leave the stock out that night and log it |
| Price breaks from company actions | See below | Break list |

**Company actions are Yahoo's weak spot.** Splits are normally corrected, but two kinds are not:

- **Demergers**, where part of the company becomes a separate stock. `VEDL` opened 63% lower on 30 Apr 2026 and `TMPV` 39% lower on 14 Oct 2025. Owners lost nothing, but a test would count a large loss.
- **Splits corrected only from 1 January.** `TRENT` appears to fall 33% on 1 Jan 2026, while the NSE's own prices that day did not move. The same happened to `MOTILALOFS`, `CGCL` and `GPIL` on 1 Jan 2024.

**The break list.** An opening price more than 20% away from the previous close is suspicious. It happened 35 times in 10 years across all 499 stocks. Four of those are wrong prices from Diwali sessions, which are dropped anyway. The other 31 can be checked by hand against NSE announcements and stored in `engine/data/breaks.json` as one of two kinds:

- `real`: a true market move. Keep it, because hiding real crashes would make the results look too good.
- `cut`: a company action or a data error. Nothing before that day is used, and no test trade may cross it. A published plan that was open that day becomes `void` and is left out of the results.

A new case during a nightly run is paused, not published, until it is in the list. An open trade in that stock shows "Vedanta changed because of a company action. Check the new prices at your broker." Demergers smaller than 20% are not caught and count as losses, which errs on the cautious side.

### Good manners and failures

- One request at a time, 0.5 s apart, with one retry after a 429 or 5xx.
- If up to 30% of stocks fail, publish the rest and show the count, for example "484 of 496 stocks". A stock without a price that day keeps its previous plan, marked with its date.
- If more fail, keep the previous files and exit with an error.
- If the NSE cannot be reached, publish without the check and say so in the data status. Never publish guessed result dates or limits.

**Yahoo is unofficial and could stop working.** All price access goes through `engine/swing/prices.py`. The replacement is the NSE's daily file: one request holds every stock, but splits must then be corrected in the engine.

**Not yet known:** whether Yahoo and the NSE answer GitHub's servers, and when Yahoo's price for the day is final. Phase 1 measures both.

NSE's page for a single stock refuses automated requests (403), so the app does not use it.

## Privacy and the lock

A GitHub Pages site is public, and so is its repository on a free account. The code can be public. The lists, plans and prices are not.

- **Your own data never leaves the device.** Account size, costs, trades, holdings, watchlist and notes are stored in the browser's own storage. The app has no upload, no analytics and no sync. The only way out is a backup or CSV file that you save yourself.
- `npm run seal` compresses and encrypts every data file with AES-256-GCM. The key comes from a passphrase through PBKDF2-SHA-256 with 600,000 rounds, and every file gets a new IV. The salt stays the same until the passphrase changes, because the device keeps only the derived key.
- You enter the passphrase once per device. The app keeps only a non-extractable key in IndexedDB, and Settings has "Lock this device".
- Use a long, generated passphrase. Anyone can download the encrypted files and try to guess it offline.
- There is no reset. If the passphrase is lost, set a new one and publish again. Trades on the device are not affected.
- Your apps on `imkulwant.github.io` share one origin, so any of them could read another's storage. This was already accepted for `learn-swedish`.

## Data files (contract)

The app decrypts each file and checks it with Zod before using it. One set of example files is tested on both sides.

```ts
type Hold = 5 | 10 | 20 | 40 | 60
type Exchange = 'NSE'                 // 'US' can be added later
type Currency = 'INR'                 // 'USD' can be added later
type Odds = { target: number; stop: number; time: number; timeQ: number[]; avgR: number; se: number }
type OddsByHold = Record<Hold, Odds>

// manifest.json: not encrypted, holds no list data
{ schemaVersion: 1, generatedAt, salt, iterations, files: { [name]: hashedPath } }

// latest: every scanned stock
{ markets: Record<Exchange, {
    signalDate, entryDate, lastExitDate: Record<Hold, string>,
    sessions: string[],               // the last 250 and the next 65 sessions
    provisionalFrom?: string,         // from here the holidays are not official yet
    method: 'A' | 'B' | 'C', beatsPar: boolean, par: OddsByHold,
    perSek: number,                   // rupees for one krona
    indexClose, indexAbove200d, shareAbove200d }>,
  scanned, failed: { symbol, reason: 'no_price' | 'price_break' | 'mismatch' | 'too_new' }[],
  checkedWithExchange: boolean,
  resultsChecked: boolean,            // false when the results calendar could not be read
  rows: { symbol, name, kind: 'stock', exchange: Exchange, currency: Currency, industry,
          oldSignalDate?: string,     // set when today's price was missing
          close, atr, tick, limit, stop, target, setups: string[],
          bandPct?: number,           // daily price limit, absent when there is no fixed one
          odds: OddsByHold, prevOdds?: OddsByHold,
          resultsOn?: string,         // announced date, never an estimate
          news?: { title, url, source, publishedAt }[] }[] }

// prices: for the charts and for advice on open trades
{ rows: { symbol, exchange: Exchange, sessions: string[], // up to 250 sessions
          bars: [open: number, high: number, low: number, close: number, volume: number][],
          splits: { date, ratio }[], dividends: { date, amount }[], breaks: string[],
          leftOn?: string }[] }                          // the day it left the index

type FigureKey =
  | 'marketValue' | 'shares'
  | 'revenue' | 'netIncome' | 'eps' | 'freeCashFlow'
  | 'revenueGrowth1y' | 'revenueGrowth3y' | 'netIncomeGrowth1y' | 'netIncomeGrowth3y' | 'equityGrowth1y'
  | 'grossMargin' | 'operatingMargin' | 'netMargin' | 'returnOnEquity' | 'returnOnAssets'
  | 'debt' | 'equity' | 'debtToEquity' | 'cashFlowToDebt' | 'equityToAssets'
  | 'priceToEarnings' | 'priceToSales' | 'priceToFreeCashFlow' | 'priceToBook'
type Figure =
  | { value: number; periodEnd: string; period: 'fourQuarters' | 'year' | 'date' }
  | { missing: 'notAvailable' | 'noProfit' | 'negativeEquity' }
type Grade = 'A' | 'B' | 'C' | 'D' | 'E'

// companies: refreshed weekly. Amounts in rupees.
{ asOf: string,
  rows: { symbol, exchange: Exchange, group: string, kind: 'company' | 'lender' | 'insurer',
          reportedIn: 'INR' | 'USD',               // converted when not INR
          figures: Record<FigureKey, Figure>,
          grades: { price?: Grade, growth?: Grade, profitability?: Grade, health?: Grade, overall?: Grade } }[] }

// record-<year>-<month>: published plans and what happened
{ plans: { id, symbol, exchange, signalDate, entryDate, hold, rank, limit, stop, target, profit, par,
           status: 'waiting' | 'open' | 'not_filled' | 'paused' | 'void' | 'closed',
           fill?, exit?, exitDate?, exitReason?: 'target' | 'stop' | 'time', r?, session? }[],
  days:  { signalDate, exchange, hold, averageR, profitRate }[] }     // all stocks, for comparison
```

- **`prices` is a separate file** so that Today opens fast on the phone. With 250 sessions for each stock, expect about 1.2 MB compressed. It loads after the list.
- **The record** holds the top 10 for each holding time every day, ranked at a fixed cost of 0.15% per side, so it does not depend on your settings. `r` is before costs, while `profit`, `par`, `averageR` and `profitRate` are after that 0.15%.
- A plan `id` is `<entryDate>-<symbol>-<hold>`. What was published is never changed. Outcomes are added separately.
- The engine follows every published plan until it closes. For a trade you took that is not in the record, the device applies the same exit rules to `prices`. Updated chances always come from the device.
- **US stocks later** need only a new `Exchange` and `Currency` value. Dates, par, method and exchange rate are already kept per exchange.
- The encrypted files live on a `data` branch, so a code change can redeploy without a new scan.

## Screens

| Screen | Content |
| --- | --- |
| **Today** | Date of the list, market line, holding time switch, top 10 with chance and par, "Show all", search, Watchlist tab |
| **Stock** | Chance against par, a three-part bar, 6-month chart with stop, target and limit, the plan in words, shares, costs, "I bought this". Tabs: Plan, What-if, Company, News. |
| **Trades** | Open trades with Hold or Exit, day number, result so far, updated chances. Closed trades and notes. |
| **Portfolio** | Value, profit, splits, risk if all stops are hit, holdings, results calendar |
| **Track record** | Predicted against actual, the top 10 against all stocks, and the backtest shown apart |
| **More** | Settings, backup and export, lock, data status, about and credits |

There is no Buy or Sell button anywhere. "I bought this" and "I sold this" only record what you did at your broker.

**Both devices from the start**

| | iPhone | Mac |
| --- | --- | --- |
| Install | Safari: Share, Add to Home Screen | Safari: File, Add to Dock. Chrome: Install. |
| Navigation | Bottom tab bar: Today, Trades, Portfolio, Record, More | Sidebar from 1024 px |
| Today and Stock | Two screens | List on the left, stock on the right |
| Portfolio, Track record | Stacked cards | Tables and charts side by side |
| Input | 44 px touch targets | Also keyboard: `/` to search, arrows to move, Enter to open |

There is one codebase. Every screen is built and tested at both sizes in the same task. The app opens offline with the last list and its date.

**Stale data.** If the list is not from the last finished session, Today shows "This list is from Tue 22 Dec. Prices have moved, so do not buy from it", and hides "I bought this". The same applies to a single row marked with an older date.

**Two devices, two separate copies.** Trades, holdings and settings live only on the device where you entered them. This is a decision, not a gap. To move them, save a backup file and open it on the other device. Settings says this in one line, and the app asks the browser to keep its storage permanently.

## Technology and repository

**App:** the same stack as `learn-swedish`: React 19, strict TypeScript, Vite, `vite-plugin-pwa`, Tailwind, Dexie, Zod, react-router, Vitest, Playwright, axe. Charts are hand-written SVG. No new runtime dependency.

**Engine:** Python 3.13. The nightly run uses the standard library only. Research adds `numpy` and `scikit-learn` in a local virtual environment. Encryption runs in Node, because Python's standard library has no AES.

**Copy and adapt from `../learn-swedish`** (the newest version of the shared code):

- Config: `vite.config.ts`, `csp.ts`, `eslint.config.js`, `vitest.config.ts`, `playwright.config.ts`, `scripts/{serve-pages,check-bundle-size,generate-icons}.mjs`, `.github/workflows/verify.yml`.
- App: `src/app/*`, `src/ui/*`, `src/platform/{storage,storageFailure,share,updates,dataMarker,theme}.ts`, `src/data/backup/*`, `src/features/updates/*`, and from Settings the backup, import, storage and appearance parts.

**Reuse from `../day-trader-skill`:**

| Skill | Use |
| --- | --- |
| scanner | The five setups, RSI, Yahoo access. Its US stock list and New York calendar wait for version 2. |
| timemachine | The replay idea, rewritten for daily bars |
| exit, budget, risk | Rules rewritten for swing trades and for the device |
| news | Headlines |
| analyst | Waits for version 2, because it reads US filings |
| entry, alerts, broker, pelosi | Not used |

Copy the needed functions into `engine/swing/`, with a header naming the source file and commit `3d0f4ef`. Keep the MIT licence text in `engine/THIRD_PARTY.md` and credit the project in the app.

```text
engine/swing/       prices, calendar, universe, setups, trade, score, replay, events, companies, rating, news, publish, scan
engine/research/    download, dataset, walkforward, report
engine/model/       model.json, REPORT.md
engine/data/        breaks.json, financials.csv
engine/tests/       unittest, offline, with recorded fixtures
scripts/            seal.mjs and the reused scripts
src/domain/         costs, odds, sizing, advice, replay, portfolio, marketTime, format   (pure)
src/data/           db, repositories, dataFiles (fetch, decrypt, Zod), backup
src/features/       unlock, today, stock, trades, portfolio, record, settings
src/app, ui, platform
```

**Device storage (Dexie, version 1)**

```ts
trades:    'id, planId, symbol, status, plan.entryDate' // paper|real, shares, fill, exit, costs, fxAtBuy, fxAtSell, notes, copy of the plan
holdings:  'id, symbol'                            // number, average price, currency, buyDate, fxAtBuy, sector, typed price and date
watchlist: 'symbol'
settings:  'key'                                   // account, limits, costs per exchange, hold, theme
keys:      'id'                                    // the non-extractable data key, never in a backup
```

Every row has `updatedAt`, so that restoring a backup keeps the newer copy, as in `learn-swedish`. The database is named `above-par`, every `localStorage` key starts with `par.`, and the service worker scope is `/above-par/`.

**Data and the service worker.** App files are precached. Data files are not: `manifest.json` is network first with a 5 second limit, then the saved copy, and hashed files are cache first. They are cached in encrypted form.

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server, with example data or your last scan |
| `npm run scan` | Runs the nightly job on the Mac |
| `npm run companies` | Refreshes the company figures |
| `npm run research` | Tests the methods, writes `model.json` and `REPORT.md` |
| `npm run verify` | Lint, types, unit tests, Python tests, build, bundle size |
| `npm run test:e2e` | Playwright at iPhone and desktop sizes |

## Working rules

1. Finish phases in order. A phase is done when its acceptance criteria pass, on both devices.
2. One commit per task, such as `feat(phase-5): add the ranked list`. Run `npm run verify` first.
3. The trade rule, costs, percentages, test method and rating above are the specification. Do not change them silently.
4. Record choices and new dependencies in `docs/DECISIONS.md`, and progress in `docs/PROGRESS.md`.
5. `src/domain` and `engine/swing/trade.py` stay pure: no network, files or clock.
6. Tests never call Yahoo or NSE, and always fix the date. (One of the skill's own tests now fails because it uses the real clock.)
7. Never put readable list data, trades, holdings, the passphrase or an email address in the repository, the site or a log.
8. Never add code that talks to a broker.
9. Stop at **[HUMAN]** tasks.

## Phased task list

### Phase 0: An installable app on both devices

- [ ] Set up git, copy the config and app shell, rename every identifier, add `DECISIONS.md` and `PROGRESS.md`.
- [ ] Build the empty shell at both sizes: tab bar, sidebar, five placeholder screens, icon, manifest, update banner.
- [ ] Add the Python layout and its tests, and make `verify` cover both languages.
- [ ] **[HUMAN]** Create the GitHub repository `above-par` and set Pages to deploy from GitHub Actions.
- [ ] **[HUMAN]** Install it on the Mac and on the iPhone.

**Acceptance:** the shell opens offline from the Dock and the Home Screen, e2e and axe pass at both sizes, and the other two apps still have their data.

### Phase 1: The lock and the pipeline

- [ ] `seal.mjs`, the unlock screen, "Lock this device", and the encrypted example files.
- [ ] The data loader: fetch, decrypt, validate and cache, with loading, wrong passphrase, error, offline and stale states.
- [ ] The nightly workflow with a small job: 25 stocks from Yahoo and the NSE's daily file, then encrypt, commit to `data` and deploy. It runs at 17:17 and again at 20:17, time zone `Asia/Kolkata`, in case the first was delayed or dropped. The second does nothing if the first worked.
- [ ] Log for each source, including the results calendar and the company figures, whether it answered GitHub's servers, and when the day's price was available and stopped changing.
- [ ] If Yahoo blocks GitHub's servers, run the scan on the Mac with `launchd` and push the encrypted files instead. If only the NSE blocks them, publish without the check. Record the outcome in `DECISIONS.md`.
- [ ] **[HUMAN]** Create the passphrase and add it as a repository secret.

**Acceptance:** three sessions in a row publish by themselves, both devices unlock and show the 25 stocks, the prices match the NSE's file, and an automatic scan finds no readable symbol list, price or chance on the site or in the `data` branch.

### Phase 2: Engine core

- [ ] `prices.py`: fetch, parse and validate bars and the exchange rate, with pacing, retry, splits, false and missing prices, and the NSE check and backup.
- [ ] `calendar.py`: sessions, holidays, full weekend sessions, the Diwali session, late holidays and the nth session, from the 2026 and 2027 circulars.
- [ ] `universe.py`: the Nifty 500 with industry and price limit, series `EQ` only.
- [ ] `breaks.json`: classify the 31 known price breaks, each with its source.
- [ ] `setups.py`: the five setups and the inputs for method C.
- [ ] `trade.py`: `swing-v1` for all five holding times, with one test per row of the rule table.
- [ ] **[HUMAN]** Ask your broker: (1) which account type you have, (2) the first day you may sell after buying, (3) whether a standing sell order works on shares bought the day before, (4) whether DDPI is active, and (5) every charge in the Costs table.

**Acceptance:** all rule tests pass, including gaps, stop and target on one day, a split, a missing session, and a limit filled during the day. With recorded prices, the false day 15 Jan 2026 is dropped, 1 Feb 2026 is filled from the NSE file, and no trade crosses the `VEDL`, `TMPV` or `TRENT` break. Setups match the skill's own output on the same prices.

### Phase 3: Research, the percentages

- [ ] Download 10 years for everything into a local cache that can resume.
- [ ] Build the dataset. Test that no input uses anything after the signal day.
- [ ] Run methods A, B and C from 2020 to 2025 for all holding times, and the exit alternatives.
- [ ] Choose by the rules above, then check 2026 once.
- [ ] `replay.py`: updated chances for open trades, checked against real outcomes, with example files for the device version.
- [ ] Write `model.json`, and `REPORT.md` in plain English with the calibration table, the results at every total cost from 0% to 0.75% per side in steps of 0.05%, and the highest cost that still makes money.
- [ ] **[HUMAN] Decision point.** Work out your own cost per side with the Costs table and find it in `REPORT.md`. If a method beats par at that cost, continue. If not, choose: continue with chances close to par, test other inputs, judged only on sessions after this report, or stop.

**Acceptance:** one command reproduces the report exactly. It states whether anything beats par, by how much, and how uncertain that is.

### Phase 4: The full nightly run

- [ ] `score.py`: apply `model.json` using the standard library, matching scikit-learn to 6 decimals.
- [ ] `publish.py`: write all data files except `companies`, and add plans and outcomes.
- [ ] `events.py`: announced result dates every night.
- [ ] `scan.py`: the whole run for the ~500 stocks, safe to repeat, with result dates and the failure and break rules above.

**Acceptance:** running twice for one session changes nothing, a simulated run over 90 sessions of invented prices fills and closes plans correctly for every holding time, a new price break is paused instead of published, a run on a holiday publishes nothing, the run still publishes with the results calendar switched off, and the app accepts the output.

### Phase 5: Today, Stock and Watchlist

- [ ] First use: every cost field, then account and holding time.
- [ ] `costs`, `odds` and `sizing`, with the examples in this plan as tests.
- [ ] Today with market line, holding time switch, search, "Show all" and Watchlist.
- [ ] Stock with chance, chart, plan, shares and costs.
- [ ] What-if.

**Acceptance:** each cost field changes the result as in the two worked examples, an empty field is refused and 0 is accepted, changing a cost or the holding time updates every chance at once, no chance appears without par, and all flows pass at both sizes and offline.

### Phase 6: Trades and Portfolio

- [ ] "I bought this", with the real price, shares and costs, editable, and notes.
- [ ] `replay`: updated chances on the device.
- [ ] Daily advice for every row of the exit table, and closing a trade with the calculated or the real charges.
- [ ] Portfolio: holdings, currencies, profit after costs, splits and total risk.
- [ ] Backup, restore, reminder and CSV export.

**Acceptance:** a trade can be followed from order to exit with a fixed clock at both sizes, portfolio totals match a hand-made example in INR and SEK, and a backup from the Mac restores on the iPhone.

### Phase 7: Company facts and rating

- [ ] `companies.py`: figures per company, 0.5 s apart, refreshed weekly, with the rules above for period, revenue check, currency and splits.
- [ ] `financials.csv`: mark the 98 financial companies as lender, insurer or other. A test fails when a financial company on the NSE list is missing from it.
- [ ] **[HUMAN]** Check `financials.csv` once.
- [ ] `rating.py`: groups, ranks and grades, with tests for a loss, negative equity, a lender, an insurer, a dollar reporter, a recent bonus issue and missing figures.
- [ ] Results calendar in Portfolio.
- [ ] `news.py`: headlines per stock.
- [ ] Company tab and News tab at both sizes.

**Acceptance:** 15 companies checked by hand against their own annual reports agree within 1%, including HDFC Bank, Infosys, Titan, one insurer and one company with a loss. Missing figures always say so. No page shows a grade beside the chance without the fixed sentence.

### Phase 8: Track record and v1.0

- [ ] Track record: predicted against actual, top 10 against all stocks, by month and holding time. The backtest is shown separately and labelled.
- [ ] Error screen, storage failure, accessibility pass, bundle limit of 250 KB, README.
- [ ] **[HUMAN]** Use it on both devices for two weeks with paper trades only, then tag `v1.0.0`.

**Acceptance:** ten sessions in a row publish without help, and Trades agrees with a manual check of three trades.

## Kept for version 2

Checked on 26 Dec 2026 and saved here so the work is not repeated.

| Topic | Finding |
| --- | --- |
| US stocks | Yahoo had 10 years for 30 of 30. Par was 49.0% at 20 sessions and 0.05% per side, and the average reached zero at about 0.37% per side. None of the five setups clearly beat par. |
| US company figures | SEC data API, company by company. It wants a contact name and email. |
| Gold | Kul's choice: Xetra-Gold, `4GLD.DE`, in euros, 10 years of prices |
| Silver | Proposed: Xtrackers Physical Silver, `XAD6.DE`, same exchange. One unit costs about €361, and it trades thinly. |
| Gold and silver on the NSE | `GOLDBEES.NS` has 10 years of prices and `SILVERBEES.NS` starts in 2022, both in rupees |

Each market needs its own par, its own test, its own costs and its own calendar. The data format already keeps all of these per exchange, so version 2 adds to what version 1 stores and changes nothing.

## Verification

| Layer | How |
| --- | --- |
| Trade rule | Table tests in Python for every rule and edge case |
| Research | Test for looking ahead, fixed seeds, 2026 checked once, reproducible report |
| Contract | The same example files pass the Python writer and the Zod reader |
| App logic | Vitest: costs, odds, sizing, advice, portfolio, market time across Swedish clock changes |
| Flows | Playwright on iPhone WebKit, desktop WebKit and desktop Chromium, with axe |
| Privacy | No request leaves the site or carries anything you entered, no readable list data in the build, tampered files are refused |
| Company figures | Hand check against company reports |
| **The percentages themselves** | **Only the track record can prove these.** Trades take up to 20 sessions at the default setting, so judge after about three months, and use paper trades until then |

## Risks

| Risk | What we do |
| --- | --- |
| The advantage over par is too small to matter | Phase 3 comes before the main screens and ends with a decision. The app states it openly. |
| **Costs are larger than the gain** | Real costs in every number, a warning when the average result is negative, and the highest workable cost in the report |
| A falling market, as in 2018, 2025 and 2026, when the average trade lost | Par is recomputed with each retraining, and the track record shows recent months separately |
| Chances look more certain than they are | Par and a range beside every chance, and a public record of predicted against actual |
| Backtest too optimistic because failed companies are missing | Compare with par, not with zero. Trust the live record over the backtest. |
| The stop order triggers but does not sell | Ask after every reached stop, tell you to sell at the next opening, and recommend a market order with protection |
| The stock is locked at its lower limit and has no buyers | Exit at the first session it can be sold, both in the test and in the advice, and show the stock's price limit on its page |
| A large fall in the first two sessions, before you can sell | Counted in the odds. Position size limits the damage. |
| The sell order is rejected because DDPI is missing | Checked once in first use, and repeated in `set_exits` |
| Account rules for non-residents differ or change | The strictest known rule is the default, and your broker confirms it before Phase 3 |
| An overnight gap past the stop | Said beside the share count, results warning, position limit |
| A false price, or a split or demerger that is not corrected | Checked against the NSE's own file, the break list, and new cases are paused |
| Yahoo or the NSE changes or blocks access | One file to replace, the NSE file as a backup, and old lists kept but marked stale |
| GitHub delays, drops or disables the schedule (public repositories stop after 60 days without activity) | Second run, the date on every screen, and a check that nightly commits count as activity |
| Passphrase guessed or leaked | Long generated passphrase, easy to replace. Personal data is never in the files. |
| The rating is read as advice to buy | Kept apart from the chance, with a fixed sentence on what it is |
| Wrong company figures | Period on every figure, revenue checked against its quarters, "Not available" instead of guesses, hand check |
| Losing trades or holdings | Backup and reminder, as in the other apps |

This is a personal tool that calculates chances from past prices. It is not financial advice, and most short-term traders lose money.

## Questions answered on 26 Dec 2026

| Question | Answer |
| --- | --- |
| Which market first? | Indian stocks on the NSE. US stocks later. |
| Should the app trade for you? | No. You place every order yourself. |
| Should trades and holdings sync between the Mac and the iPhone? | No. Personal data is stored only on the device. |
| What does the broker charge? | The app offers a field for every kind of charge, and you enter 0 where there is none. |
| Which gold fund, in version 2? | Xetra-Gold |

## Still open

None of these blocks Phase 0.

1. **Which account type will be used?** It decides the commission, whether currency is exchanged, and which brokers are possible. Kul decides this privately. The answer is not written here, because this file becomes public.
2. **What does your broker charge, and when may you sell?** Phase 2 lists the five questions to ask.
