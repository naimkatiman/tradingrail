Changelog
=========

The command line, MCP server, GitHub Action and library. The browser app's versions are in [docs/releases.md](docs/releases.md).

Unreleased
----------

From an agent pickup test on a TradingView list of trades:
- With `--trials` above 1, the Sharpe line always says what luck alone would show for that many versions, even when the Sharpe is already under the bar. Before, `--trials 30` and `--trials 1` printed the same report.
- A trade list's later 30% is called "the last 30%", not unseen data, and the report says so when `--trials` is above 1.
- Trade prices are checked against the candles. A list kept on another clock is named, with the hours it is off, and the random-trade result is not trusted in the agent answer.
- With candles, the report prints the market's own move over the same period.
- `--spread`, `--slip`, `--fee`, `--delay`, `--minutes` and `--gap` on a trade list stop with exit 1 instead of being ignored.
- A gate that cannot apply, such as `--require-edge` on a trade list or `--beat-random` without candles, exits 1 (usage), not 3 (failed).
- A failed gate prints once, and stderr says "TradingRail check failed".
- With prices and sizes in a trade list, the report says how much went to costs and what the net would be at double that.
- A Claude Code plugin, TradingRail Backtest Check, in `plugins/tradingrail/` with the `check-backtest` skill and 12 pickup prompts. Install with `/plugin marketplace add naimkatiman/tradingrail` and `/plugin install tradingrail@tradingrail`. `scripts/build-plugin.js` copies the engine in from the source, and a test fails when the copy is out of date.
- With prices and sizes in a trade list, the report gives the return on the average position beside the market's move. With the clock check off, random trades say they were not judged.
- A signals report says `PASS` only when every check that ran passed (luck test, random entries, Sharpe gate), as a trade list already did. The demo is now `UNPROVEN`. The Markdown heading reads "TradingRail check".
- The costs already in a trade list are found when every trade makes a similar move, as in a steady trend, where the earlier check gave up. A freqtrade result where only one strategy closed trades reads that one and says so.
- A price file with no symbol column, such as a TradingView chart export ("BINANCE_BTCUSDT, 60.csv"), an MT5 bar export or a Binance download, takes its market from its file name or from the trade list, so `--symbol` is no longer needed there.
- On Node older than 22.13 the command line and MCP server stop with a sentence naming the version needed, instead of a crypto error.
- A manual workflow publishes server.json to the MCP registry once 1.5.0 is on npm. It pins the registry's publisher to one release and checks its checksum.
- The marketplace entry and the Codex manifest carry the approved listing text and the privacy page.
- The website's llms.txt lists the GitHub install commands, the new tool names and the plugin.
- A golden test writes the same twelve trades in every backtester format and checks they give the same net and the same costs.
- A weekly workflow runs every published command from an empty folder on Node 22 and 24.
- A missing file says which path was tried and from which folder, instead of a bare system error. `template --help` prints its usage.
- `check_backtest` says it is for overfit or lucky results and points to `check_lookahead` for look-ahead bias.

1.5.0
-----

First release on npm: `npx tradingrail …` works without GitHub.

**Is the strategy real?**
- `audit --beat-random` fails a strategy that does not beat random entries in the same market, so a rising market's free profit no longer passes.
- `audit --min-sharpe 1.5` fails a strategy whose Sharpe ratio after costs on the later, unseen 30% is below the bar or within what luck would show for `--trials` versions.
- `audit --require-edge` fails a result that could be luck. Every report has a luck test.
- `peek --run "<your command>" --prices <file>` runs your strategy on full and shortened prices and catches signals that used prices from the future. The Action does the same with `peek-command`. `peek --full --cut` compares two signal files you made yourself.

**Bring your own data**
- `audit --trades` reads a TradingView Strategy Tester "List of trades" CSV, a freqtrade backtest result (.json or .zip), a backtesting.py `stats['_trades']` CSV and a vectorbt `records_readable` CSV, as well as trades CSV, MT5 Positions and MT4 Detailed Statement reports. The report is in account currency: net, profit factor, drawdown, longest losing run, weakest entry hours, habit flags, a 1,000-run resampled drawdown and the Sharpe gate. Add `--prices` and the trades are compared with random trades of the same sides and lengths, with `--beat-random` as the gate. With both `--trades` and `--prices` and no `--rule`, the report is now the trade report (the Action too); add `--view lab` for the old behaviour.
- `telegram` turns a Telegram Desktop channel export into a signal CSV to review, and says how many posts it skipped and why.
- `init` adds a CI workflow and sample files to a strategy repo: a cost gate on signals, `--kind trades` for a backtest's trade list, or `--kind peek` for a look-ahead run. `template` prints a sample of each file type.

**Reports and CI**
- `--format text` and `--format markdown` print readable reports. `--summary "$GITHUB_STEP_SUMMARY"` adds a table to a GitHub Actions run.
- The GitHub Action (`uses: naimkatiman/tradingrail@main`) takes every gate as an input and sets `net`, `gross`, `passed` and `report` outputs.
- `--fail-if-expectancy-lte` read a field that does not exist: it always failed on the command line and always passed over MCP. Fixed.

**MCP server and library**
- Tools are named for the job: `check_backtest`, `check_signals`, `check_sharpe` (new: is a quoted Sharpe luck, from the numbers alone), `check_lookahead` and `measure_broker_spreads`. Answers start with a verdict, one sentence, rounded numbers, warnings and a next step, with `detail: true` for the full report. `mcp --all` adds `stress_test_strategy`, `verify_public_record` and `extract_telegram_signals`. The old names `audit_signals` and `audit_trade_journal` still answer. `audit_trade_journal` reads the same trade lists and returns a trade summary.
- Every tool has a title and read-only, offline hints, so clients can run it without asking each time.
- `tradingrail mcp --http` serves the same tools over Streamable HTTP at `/mcp`. Off a loopback address it refuses file paths.
- Arguments are checked against each tool's schema, and errors say what to fix. `initialize` tells the agent which tool fits which data.
- `llms.txt` is a short guide for AI assistants. A contract test calls every tool from a packed install before each release.
- `server.json` for the official MCP registry, as `io.github.naimkatiman/tradingrail`.
- The library entry exports the luck test, random-entry comparison, Sharpe gate, look-ahead check, Telegram extractor and trade-list reader.

**Open Broker Spread Index**
- `index merge --format markdown` prints a leaderboard, and `data/spread-index/INDEX.md` is checked in CI.
