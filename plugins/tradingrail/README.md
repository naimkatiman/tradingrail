# TradingRail Backtest Check

Find out whether a trading backtest holds up before you risk money on it.

Give the assistant the file your platform already makes and ask "Is this strategy real?" It reads:

- TradingView: Strategy Tester, List of trades (CSV)
- MetaTrader 5 and 4: the HTML report
- freqtrade: the backtest result (.json or .zip)
- backtesting.py and vectorbt: the trade list (CSV)
- your own signals with entry, stop and target, plus candles

## What it checks

- **Costs:** the result after spread, slippage, fees and delay, for signals with candles.
- **A rising market:** whether the same trades at random moments did as well.
- **Luck and overfitting:** a Sharpe check on the later part of the record that allows for how many versions you tried.
- **Look-ahead:** whether your strategy used prices it could not have known yet.

"Not proven" is a common and honest answer. A pass is not a promise, and this is not investment advice.

## What it runs and what it sends

The skill runs the TradingRail command line tool included in this plugin, with Node.js 22.13 or newer. The tool reads only the files you point it at. It makes no network requests, collects nothing, needs no account or key, and places no orders. TradingRail's optional MCP server is in the same files, and the skill doesn't start it. The look-ahead check can run your own strategy command, and only when you give it one.

The assistant you use still sees what you share with it, under its own privacy terms.

## Install in Claude Code

    /plugin marketplace add naimkatiman/tradingrail
    /plugin install tradingrail@tradingrail

Or from a terminal: `claude plugin marketplace add naimkatiman/tradingrail`, then `claude plugin install tradingrail@tradingrail`.

## Help

Source, full documentation and issues: https://github.com/naimkatiman/tradingrail

MIT licensed. Made by Naim Katiman.
