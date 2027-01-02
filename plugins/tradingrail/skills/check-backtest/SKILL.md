---
name: check-backtest
description: Checks whether a trading backtest holds up. Use when the user shares a TradingView "List of trades" CSV, an MT5 or MT4 report, a freqtrade backtest result (.json or .zip), a backtesting.py or vectorbt trade list, or dated signals with prices, or asks whether a strategy is real, overfit, lucky, has look-ahead bias or is still profitable after spread and slippage. Reports the result after costs, the costs already in the export, the market's own move, a comparison with random trades in the same market, and a Sharpe check on the last 30% of trades that allows for how many versions were tried. Not for live prices, trade ideas, forecasts or placing orders.
license: MIT
---

# Check a backtest

Runs offline on the user's files with Node.js 22.13 or newer. Sends nothing anywhere and places no orders.

## 1. Run it

The command line is `scripts/bin/tradingrail.js` inside this skill's folder. Call it by its full path, because the user's files are usually somewhere else. Check `node --version` first; below 22.13, say so and stop.

| The user has | Command |
|---|---|
| A trade list or broker report | `node <skill>/scripts/bin/tradingrail.js audit --trades FILE --format text` |
| The same, plus candles for that market | add `--prices CANDLES.csv --beat-random` |
| Signals with entry, stop and target, plus candles | `audit --signals SIGNALS.csv --prices CANDLES.csv --format text` |
| A strategy script that may read future prices | `peek --run "COMMAND" --prices CANDLES.csv` |

Add when known, and ask once if not:
- `--trials N`: how many versions or settings the user tried before keeping this one (leave it out for one). The report then says what Sharpe luck alone would show.
- `--symbol XAUUSD`: when the file doesn't name the market (backtesting.py always needs it).
- `--strategy NAME`: a freqtrade result where more than one strategy closed trades. With only one, it is read and named.
- `--spread`, `--slip`, `--fee`: basis points, for signals only. A trade list already holds the costs its backtest charged, so these are refused there.

Exit 0 means every check you asked for passed, 3 means a check failed (an answer, not a crash), 1 means the input or a flag was wrong, with a sentence saying why. Fix a 1 from its sentence and run again.

## 2. Read the result

- **Verdict:** PASS, UNPROVEN, FAIL, LOSES (trade lists) or LOSES AFTER COSTS (signals). FAIL means a check you turned on, such as `--beat-random` or `--min-sharpe`, did not pass; each one is listed at the end. UNPROVEN means no such check failed but the evidence is not there yet: the luck test is unproven (signals), the Sharpe on the last 30% is under the bar (1.5 a year unless `--min-sharpe` says otherwise) or within luck, random trades or entries did as well, or the clock check is off. PASS needs every check that ran to pass. UNPROVEN is common and honest.
- **Return:** the net as a share of the average position, so it can sit beside the market's move. Shown only when trades never overlap and nearly every trade has prices.
- **Market, buy and hold:** the market's own move over the same dates. Compare the strategy with it; it is often the clearest number.
- **Random trades:** the same trades slid to random moments in the same market. If random sets often did as well, the timing adds nothing, even when the net is positive.
- **Sharpe, last 30%:** the later part of the same export. With `--trials` above 1 it says what luck alone would show. It is only out of sample if the user didn't tune on it, and the report says so.
- **Costs in the export:** shown when the export has entry and exit prices and sizes: what they say went to costs, and the net at double that. If doubling wipes out the profit, the result depends on cheap execution. "Charged almost no costs" means the backtest assumed free trading.
- **Clock check:** shown only when trade prices don't fit the candles. When the times look shifted, it names how many hours; otherwise it says the candles may be for another market or price feed. Ask the user to export both files in UTC and run again; until then the random-trade result is not judged.
- **Resampled:** how deep the drawdown gets if the same trades come in another order.

## 3. Tell the user

Leave out the report digest and its fingerprint sentence; they are for checking a saved report later. Give the verdict first, then the one or two numbers behind it (net against the market's move, random trades, the Sharpe against the luck level), the costs and trials assumed, and what would settle it. Never say a strategy will make money. This is research, not investment advice.
