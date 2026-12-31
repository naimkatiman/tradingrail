TradingRail
===========

[Open TradingRail](https://tradingrail.com/) · [TradingRail in 30 seconds](https://naimkatiman.github.io/trading/tradingrail/) · [Live quotes](https://tradingrail.com/quotes/) · [Open in Lite](https://tradingrail.com/?lite=1) · [Download TradingRail for offline use](https://github.com/naimkatiman/tradingrail/releases/download/tradingrail-v1.3.1/TradingRail.html) · [Browse the original 21 versions](docs/releases.md)

**See what spread, slippage and your own habits really cost your trading.** Free and open source. It runs in your browser with no sign-up and no broker login, and your files never leave your device.

Open-source, local-first execution-cost verification. Replay trading signals after spread and slippage, measure what your broker actually quoted, gate AI trading agents in CI or over MCP, and contribute anonymized receipts to the Open Broker Spread Index. Runs in your browser or Node 22+ with zero dependencies and no broker login. Places no orders.

**For AI agents.** One job: tell whether a backtest or signal feed holds up after costs, luck and random entries. One command, no install or key: `npx -y github:naimkatiman/tradingrail audit --trades <export> --prices <candles> --trials <versions tried> --beat-random --format text`. It reads TradingView, MT4, MT5, freqtrade, backtesting.py and vectorbt exports. Exit 0 passed, 3 checked and failed, 1 bad input with a sentence saying why. MCP: `claude mcp add tradingrail -- npx -y github:naimkatiman/tradingrail mcp`. Claude Code plugin: `/plugin marketplace add naimkatiman/tradingrail`, then `/plugin install tradingrail@tradingrail`. More in [AGENTS.md](AGENTS.md) and [llms.txt](llms.txt).

![TradingRail demo: SignalProof on a synthetic gold example drops from +44.75R to +36.69R when spread and slippage double, then Checkup, Strategy Lab and FX exposure](docs/demo.gif)

*Synthetic gold example. Doubling spread and slippage takes the result from +44.75R to +36.69R. One R is the planned entry-to-stop distance.*

Try it with your own data
-------------------------

| You want to know | Bring this | Open |
| --- | --- | --- |
| Whether a backtest holds up: Sharpe on its later trades, how deep the drawdown could go, and random trades in the same market | TradingView: Strategy Tester, List of trades, download CSV (plus Export chart data for the random-trades check). Or a freqtrade, backtesting.py or vectorbt trade list. [Guide](https://tradingrail.com/guides/check-tradingview-strategy/) | [Checkup](https://tradingrail.com/#journal) |
| Which hours, sizes and charges cost you money | MT5 desktop: History tab, set to Positions, right-click, Report, HTML. MT4: Account History, right-click, Save as Detailed Report. Or a trades CSV | [Checkup](https://tradingrail.com/#journal) |
| Whether a signal channel's calls made money after spread | Telegram Desktop: chat menu, Export chat history, JSON (a channel that writes calls its own way: Telegram format, Make a signal CSV to check). Plus M1 bars for the same symbol from MT5 (View, Symbols, Bars, Export), TradingView, Dukascopy or Binance | [SignalProof](https://tradingrail.com/#signals) |
| What your broker really quotes, hour by hour | MT5: View, Symbols, Ticks, Request, Export | [FX](https://tradingrail.com/#market), then Check my broker spread |
| Whether a simple rule survives costs and a later period | Candles for one market | [Strategy Lab](https://tradingrail.com/#lab) |

Every view opens with a labelled synthetic example first, so you can see what you'll get before you import anything. A file the import can't read says why and what to save instead: a Deals-mode MT5 report, a report in another language, an Excel workbook, re-saved spreadsheet dates or missing columns. The browser and the command line give the same numbers for the same files; a test checks it. Tick **Remember these files in this browser** on import and they reopen on your next visit. Clear data forgets them.

CLI, CI cost gate & MCP server for AI agents
--------------------------------------------

Find out in one command whether a signal feed still makes money after spread, slippage, fees and delay. Node 22+, zero dependencies, no install, no account, places no orders.

Five ways a backtest fools you, and the check for each:

| The backtest looks good because | Check | Fails with exit code 3 |
| --- | --- | --- |
| Costs were left out or set too low | `audit` replays every fill after spread, slippage, fees and delay | `--fail-if-net-lte 0` |
| It read prices from the future | `peek --run "python strategy.py" --prices prices.csv` | on any peek |
| The market went up, so anything long made money | random entries in the same market | `--beat-random` |
| You tried 50 versions and kept the best | Sharpe on the unseen 30%, against what luck would show for that many tries | `--min-sharpe 1.5 --trials 50` |
| A lucky run of wins | luck test, and 1,000 resampled runs of your own trades | `--require-edge` |

Each check has its own section below. The question most people bring is a backtester's trade list, the candles for that market and how many versions they tried:

    npx -y github:naimkatiman/tradingrail audit --trades "RSI_Dip_Buyer_BINANCE_BTCUSDT_2026-10-30_7c1d2.csv" \
      --prices BTCUSDT_60.csv --trials 30 --beat-random --format text

```text
  Verdict                  FAIL
  Trades                   145 from 2026-02-03 to 2026-10-29 (win rate 47.6%)
  Net result               +1464.31
  Return                   +14.6% of the average position of 10000.00, one position at a time
  Costs in the export      The prices and sizes in the export say about 1450.06 went to the commission, spread and slippage the backtest charged, over 145 trades (10.00 a trade). At double that cost the net would be +14.25.
  Market, buy and hold     +76.9% from 2026-02-03 to 2026-10-29
  Random trades            ... 37% of 1,000 random sets did as well, so the timing adds nothing clear.
  Sharpe, last 30%         ... 1.26 a year over 44 trades and 85 days. With 30 versions tried, luck alone would show about 4.32, and the chance it is truly above that is 7%. It is also below the bar of 1.50.
  Versions tried           30. The last 30% is part of the same export these settings were chosen on, so it is not unseen data.

  ✗ Random trades: failed (see above)
```

A strategy that made 14.6% in a market that rose 77%, did no better than random trades, and would barely break even at double the costs. The files are synthetic, from the agent pickup test. Signals work the same way, with `--signals` in place of `--trades`:

    npx -y github:naimkatiman/tradingrail audit --demo XAUUSD --format text

```text
TradingRail audit · XAUUSD · signals · synthetic data

  Verdict          UNPROVEN
  Signals scored   126  (win rate 61.1%)
  Gross result     +57.35 R
  Modeled costs    -12.60 R  (22.0% of gross)
  Net after costs  +44.75 R
  Per signal       +0.355 R
  Max drawdown     12.30 R
  Profit factor    2.00
  Holdout (unseen) +14.78 R over 38 signals
  Bootstrap 5th pct +24.7% return over 126 signals
  Luck test        Unlikely to be luck: no-edge signals look this good at most 0.8% of the time, over 126 signals, with 2 edited or unfinished counted as losses.
  Random entries   Random entries in the same market made −0.05R a signal on average; these made +0.36R. Fewer than 1% of 1,000 random sets did as well, so the entry timing adds something.
  Sharpe gate      Too little unseen data to judge: 39 signals over 8 days after the split. The gate needs at least 60 days, so it fails.
```

Then point it at your own files (`npx -y github:naimkatiman/tradingrail template signals` prints the column layout):

    npx -y github:naimkatiman/tradingrail audit --prices quotes.csv --signals ideas.csv --spread 2.0 --slip 0.5 --format text

Add `--fail-if-net-lte`, `--fail-if-expectancy-lte` or `--fail-if-cost-share-gte` and the command exits with code 3 when the strategy misses the bar. `--format markdown` prints a table, and `--summary <file>` appends one while stdout stays JSON.

### Check a TradingView, freqtrade, backtesting.py or vectorbt backtest

Download the trade list your backtester already makes and get the numbers that decide whether to trade it: net, profit factor, drawdown, the longest losing run, the weakest entry hours, how deep the drawdown gets when the same trades are drawn again 1,000 times, and a Sharpe gate on the later 30% of trades.

- **TradingView:** Strategy Tester, List of trades, Download. TradingView's download name usually holds the market, and it is read from there; if not, add `--symbol`. Times are in your chart's time zone. `--offset` moves the candles too, so set the chart to UTC before you download, or export the candles in the same zone; the clock check tells you when the two don't line up.
- **freqtrade:** the result in `user_data/backtest_results`, `.zip` or `.json`. Add `--strategy` if it holds more than one.
- **backtesting.py:** `stats['_trades'].to_csv('trades.csv')`, then add `--symbol`.
- **vectorbt:** `pf.trades.records_readable.to_csv('trades.csv')`. Add `--symbol` unless the Column holds the market's name.

```sh
npx -y github:naimkatiman/tradingrail audit --trades RSI_Strategy_BINANCE_BTCUSDT_2026-01-05.csv --format text
npx -y github:naimkatiman/tradingrail audit --trades backtest-result-2026-01-05.json --min-sharpe 1.5
```

No terminal needed: in [Checkup](https://tradingrail.com/#journal), choose the same file as Closed positions (unzip a freqtrade .zip first). The symbol and clock offset are under Clock and price settings.

On the sample trades (`npx -y github:naimkatiman/tradingrail template trades > trades.csv`):

```text
TradingRail audit · closed trades · user supplied data · results in account currency

  Verdict                  UNPROVEN
  Trades                   128 from 2026-01-05 to 2026-01-26 (win rate 51.6%)
  Net result               +609.44
  Per trade                +4.76
  Average win / loss       +46.72 / -39.90
  Profit factor            1.25
  Max drawdown             -250.64
  Longest losing run       5 trades
  Weakest entry hours      00–08 UTC: -87.60 over 44 trades
  Larger entry after loss  6 trades, +84.96 in total
  At least 2× median size  11 trades, +84.56 in total
  No recorded stop         10 trades, -40.90 in total
  Resampled 1,000 times    if the next trades look like these: drawdown -353.75 typical, deeper than -710.85 in 5% of runs, and the total ends at or below zero in 10.7%
  Sharpe, last 30%         Too little data in the last 30% to judge: 39 trades over 8 days. The gate needs at least 60 days.
```

Results stay in your account currency, after the commission your backtest already charged. Add `--prices` with candles for the same market and the whole set of trades is slid to 1,000 random moments in that market, keeping each trade's side and length and the gaps between them, so a rising market's free profit doesn't count; `--beat-random` turns that into a CI gate. When the export has prices, each entry and exit is checked against its candle, and a trade list kept on another clock (TradingView exports in the chart's time zone) is named with the hours it is off. A trade list has no stops, so the luck test still needs a signal file and `--require-edge` stops with a usage error (exit 1). Its net already holds the costs the backtest charged, so `--spread`, `--slip`, `--fee`, `--delay`, `--minutes` and `--gap` are refused rather than ignored. The last 30% of a trade list is part of the export you tuned on, so it is called that, not unseen data, and with `--trials` above 1 the report says what luck alone would show. `--fail-if-net-lte`, `--fail-if-expectancy-lte` (per trade) and `--min-sharpe` work as CI gates on trade lists too. Open trades at the end of the test are left out and counted. The resampled runs reuse your own trades, so they show how much the record's shape owed to the order things happened in, not what the market will do next. They need at least 30 trades.

### Is it an edge, or luck?

A strategy with no edge at all still ends above zero about half the time, so a positive total is not a pass. Every audit now runs a luck test and says `PASS`, `UNPROVEN` or `LOSES AFTER COSTS`. `PASS` needs every check that ran to pass: the luck test, random entries and the Sharpe gate. The demo above is `UNPROVEN` because its 8 days after the split are too few for the Sharpe gate. Add `--require-edge` to fail the build until the result is unlikely to be luck, and `--trials 20` if you tried 20 versions and kept the best one.

How often each check approves a strategy that has **no edge**, out of 4,000 simulated strategies per row (1,000 for the last three, which replay signals on random prices):

| No-edge strategy, 30 signals | Net above 0 | t-test | Luck test |
|---|---|---|---|
| Coin flip, 1R each way | 43% | 4.9% | 0.3% |
| 95% win rate, rare full loss | 55% | 21% | 0.0% |
| 99% win rate, rare 2R loss | 73% | 73% | 0.0% |
| Five signals open at once | 44% | 19% | 0.0% |
| Tight target, wide stop | 54% | 26% | 0.0% |
| Entry quoted long after the price ran | 100% | 94% | 0.0% |
| Coin flip, losing posts edited afterwards | 100% | 98% | 0.0% |

Checked again after every new signal, as a CI gate does, a t-test wrongly approves 31% of coin flips and 71% of the tight-target replays. This test approved at most 3.1% of any of them. Its limit is 5%, as long as losses stay within twice the loss at the stop. Signals that were edited, or entered without a known result, count as losses. It cannot see posts that were deleted, or rewritten so they no longer read as signals. Run `npm run calibrate` to reproduce the table.

The price is patience: it approves a real +0.20R edge 37% of the time at 300 signals and 94% at 1,000. `UNPROVEN` means "not enough evidence yet", not "bad". A pass is about the signals you supplied. It cannot promise the next one.

### Did it beat random entries?

The luck test asks whether signals with no profit after costs could look this good. It does not ask whether the market simply rose, so random buys in a strong uptrend can pass it. Strategy Lab's **Compare with random entries** replays each scored signal at random moments in the same market and period, with the same side, stop and target distances, time limit and costs, and reports how often the random sets did as well.

Share of simulated runs called a pass, 60 runs per row, 126 signals with a 2% stop on hourly gold-like prices. Reproduce with `node scripts/random-entries-check.mjs 11 60`:

| Signals | Luck test | Beat random entries |
|---|---:|---:|
| Random buys, flat market | 2% | 2% |
| Random buys, market up 30% a year | 8% | 5% |
| Random buys, market up 60% a year | 25% | 3% |
| 60% of signals see two days ahead, flat market | 17% | 90% |
| The same, market up 60% a year | 25% | 87% |

The price model is ours and simple, so read these as sizes, not exact rates. The comparison lives in `lib/random-entries.js`.

The same comparison runs from the command line and in CI. `--format text` prints it, `--beat-random` exits with code 3 unless the signals beat random entries, the GitHub Action takes `require-beat-random: 'true'`, and `check_signals` reports it (with `requireBeatRandom` as a gate).

### Kill what fails on unseen data

Strategy Lab's **Sharpe gate** judges only the later part of the record, the holdout the Lab already shows. It passes a strategy when two things hold:

1. Its Sharpe ratio after costs on that unseen part is at least the bar, 1.5 a year by default.
2. It is clearly above what luck alone would show, given how many versions were tried. Try 20 rules with no edge and the best holdout Sharpe is the largest of 20 noisy numbers, not zero. The gate needs a 95% chance that the true Sharpe is above that luck level, allowing for sample length, skew and fat tails (the deflated Sharpe ratio of Bailey and López de Prado).

Net R per signal is booked on the UTC day each signal closed, every calendar day counts, and the daily ratio is scaled by √365. Booking at the close hides swings while a trade is open, so long holds look smoother than they were. Below 30 unseen signals or 60 unseen days the gate does not judge and fails closed.

How often a family of strategies gets at least one pass, 200 families per row, 300 signals a year each, 1.5R target and 1R stop. Reproduce with `node scripts/sharpe-gate-check.mjs 3`:

| Strategies tried | Tries counted | Tries ignored |
|---|---:|---:|
| 1 with no edge | 4% | 6% |
| 20 with no edge | 0% | 65% |
| 100 with no edge | 0% | 99% |
| 1 with a +0.25R edge (unseen Sharpe about 3) | 63% | 64% |

A short unseen period is where a bar alone fails. One no-edge strategy, one signal a day, from the same script:

| Unseen part | Sharpe above 1.5 by luck | Passes the gate |
|---|---:|---:|
| About 60 days | 19% | 4% |
| About 110 days | 20% | 5% |
| About 360 days | 7% | 6% |

The gate keeps a no-edge strategy's pass rate near its 5% limit at any length, because a short sample needs a much higher Sharpe to reach 95% confidence.

From the command line and in CI, `--min-sharpe 1.5` exits with code 3 unless the gate passes, counting `--trials` as the versions tried, and fails on too little unseen data. The GitHub Action takes `min-sharpe: '1.5'`, and the MCP tools return the Sharpe result (with `minSharpe` as a gate on `check_signals`, and `check_sharpe` for a Sharpe you only have as a number).

The gate lives in `lib/sharpe-gate.js`. A rule that passes has survived one honest test, not proved it will keep working.

### Does your strategy peek at the future?

The most common reason a backtest looks too good is a rule that reads a price it could not have known yet: the next candle, a day's close at noon, an average of the whole history. Let TradingRail run your strategy on all your prices and on shortened copies, and compare the signals:

```sh
npx -y github:naimkatiman/tradingrail peek --run "python strategy.py" --prices XAUUSD_M15.csv
```

Your command reads prices from the file in `$TRADINGRAIL_PRICES` and writes a signal CSV to `$TRADINGRAIL_SIGNALS`. The shortened copies keep your file's own header and lines, so the script needs no changes beyond those two paths. Each copy ends on a bar where the full run placed a signal, because a rule that reads one bar ahead changes only the signal on the last bar kept. `--cuts 3` adds a third copy. If your rule skips the last bar as still forming, its signal there drops out of the shortened run and shows as a peek; `--grace` with that bar's length in minutes ignores it, but then a next-bar peek goes unseen too. [examples/peek-strategy.mjs](examples/peek-strategy.mjs) is a ten-line strategy to try it on, with a peeking version one argument away. In the GitHub Action, set `peek-command` and `prices`, and the job fails when a signal peeks.

If your strategy can't take a price file, run it twice yourself and compare the two signal files:

```sh
npx -y github:naimkatiman/tradingrail peek --suggest --full signals-full.csv
npx -y github:naimkatiman/tradingrail peek --full signals-full.csv --cut signals-cut.csv --cut-at "2026-03-02 14:05:00"
```

A rule that reads only the past gives identical signals up to the cut. Any signal there that changed, vanished or appeared needed later prices, and the command exits with code 3. `--cut-at` is the time of the last price kept in the shortened run. A next-candle peek only shows at the bar just before the cut, so `--suggest` picks cut times at your own signals; try two or three. Either way, your strategy runs only on your own machine or CI runner.

### Does that Telegram signal channel make money after costs?

1. In Telegram Desktop, open the channel, choose Export chat history, pick JSON and untick photos and files.
2. In MT5, open View > Symbols > Bars for the same market and dates, choose M1 or M5, Request, then Export.
3. Turn the export into a signal file, read it, then audit it:

```sh
npx -y github:naimkatiman/tradingrail telegram result.json --symbol XAUUSD > signals.csv
npx -y github:naimkatiman/tradingrail audit --prices XAUUSD_M5.csv --signals signals.csv --symbol XAUUSD --offset 120 --spread 2.0 --slip 0.5 --format text
```

`--offset` is your broker's clock in minutes east of UTC (120 for UTC+2), because MT5 exports broker time while Telegram stamps UTC.

The extractor reads BUY/SELL, the market (GOLD counts as XAUUSD), entry, SL and TP1, across multi-line posts with emoji. It skips replies, entry zones and posts missing a stop or target, and tells you how many it skipped and why. Use `--zone mid`, `--zone first` or `--target last` to choose for yourself. Nothing is guessed inside the audit: you review the CSV first.

### GitHub Action: stop merging strategies that lose after costs

```yaml
# .github/workflows/strategy.yml
on: [push, pull_request]
jobs:
  cost-gate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: naimkatiman/tradingrail@main
        with:
          prices: data/xauusd-m5.csv
          signals: signals/latest.csv
          spread: '2.0'
          slip: '0.5'
          fail-if-net-lte: '0'
          # require-edge: 'true'   # stricter: also fail while the result could be luck
```

Or let the CLI add it for you, with synthetic sample files you then swap for your own:

    npx -y github:naimkatiman/tradingrail init                 # cost gate on signals and prices
    npx -y github:naimkatiman/tradingrail init --kind trades    # check a backtest's trade list
    npx -y github:naimkatiman/tradingrail init --kind peek      # run your strategy twice to catch look-ahead

Every run writes the after-cost table to the job summary and sets the `net`, `gross`, `passed` and `report` outputs. Try it with `demo: XAUUSD` before you have files.

### MCP server for AI trading agents

Give Claude, Codex, Gemini CLI, Cursor or any MCP client checks a strategy must pass before the agent believes a backtest. Everything runs on your machine with no network calls, and every tool is read-only.

| Client | Add it |
| --- | --- |
| Claude Code | `claude mcp add tradingrail -- npx -y github:naimkatiman/tradingrail mcp` |
| Codex CLI | `codex mcp add tradingrail -- npx -y github:naimkatiman/tradingrail mcp` |
| Claude Desktop, Cursor, Gemini CLI | the `mcpServers` block below, in `claude_desktop_config.json`, `~/.cursor/mcp.json` or `~/.gemini/settings.json` |
| VS Code | the same block under `"servers"` in `.vscode/mcp.json`, with `"type": "stdio"` |
| Clients that connect to a URL | `npx -y github:naimkatiman/tradingrail mcp --http --port 8787`, then `http://127.0.0.1:8787/mcp` |

```json
{
  "mcpServers": {
    "tradingrail": {
      "command": "npx",
      "args": ["-y", "github:naimkatiman/tradingrail", "mcp"]
    }
  }
}
```

ChatGPT's connectors and the xAI API connect only to servers they can reach over HTTPS, so they need `--http` running behind an HTTPS address. The Grok app lets any user add an MCP server by its public URL ([xAI's connector docs](https://docs.grok.com/grok/connectors)), so it needs the same `--http` setup. Gemini CLI runs the server locally. Off a loopback address the HTTP server refuses file paths, so a hosted copy never reads its own disk. Agents then pass file contents as the `*Text` arguments.

Tools: `check_backtest` for a backtest's trade list, `check_signals` for signals and candles, `check_sharpe` for a quoted Sharpe ratio and the number of versions tried, `check_lookahead` and `measure_broker_spreads`. `tradingrail mcp --all` adds `stress_test_strategy`, `verify_public_record` and `extract_telegram_signals`. Each answer starts with a verdict (passes, not proven, fails or too few to judge), one sentence, rounded numbers, warnings and a next step, under 4 KB; `detail: true` adds the full report. The server tells the agent which tool fits which data, and a wrong or misspelled argument comes back as an error naming the fix. Ask "check my TradingView backtest" or "is a Sharpe of 1.8 after 40 tries luck?". [llms.txt](llms.txt) is a short guide for AI assistants.

### Measure what your broker actually quoted

    npx -y github:naimkatiman/tradingrail spreads --ticks mt5-ticks.tsv --symbol XAUUSD --offset 120 --units 100
    npx -y github:naimkatiman/tradingrail spreads --ticks mt5-ticks.tsv --symbol XAUUSD --offset 120 --broker "Broker Name" --account raw --receipt > receipt.json
    npx -y github:naimkatiman/tradingrail index merge data/spread-index/*.json --format markdown

Open Broker Spread Index (`tradingrail-spread/0.1`)
---------------------------------------------------

In MT5 Spreads (`Broker spread check -> Export anonymized Open Spread Index receipt`) or via `tradingrail spreads --receipt`, TradingRail computes nearest-rank median, P95, peak, and UTC-hour spreads in basis points, strips all raw ticks, timestamps, units, and account IDs, and signs the canonical summary with SHA-256. See the current [leaderboard](data/spread-index/INDEX.md), and read [data/spread-index/README.md](data/spread-index/README.md) and [data/spread-index/SCHEMA.json](data/spread-index/SCHEMA.json) to contribute verified receipts via PR. Rankings sort strictly by ascending tick-weighted `medianBps`, then `p95Bps`.

![FX exposure with dated ECB reference data](docs/exposure.png)

Live indicative quotes
----------------------

Open [Live quotes](https://tradingrail.com/quotes/) for immediate access without an account, token or signup. Share [gold](https://tradingrail.com/quotes/#XAUUSD), [EUR/USD](https://tradingrail.com/quotes/#EURUSD) or [Bitcoin](https://tradingrail.com/quotes/#BTCUSD) directly. Copy market link shares only the selected symbol. Select gold, EUR/USD or BTC/USD to compare the latest spread with up to 60 observations. A quiet market can leave an instrument blank. The screen hides prices after ten seconds and labels fallback snapshots. Pause clears the session. [BiQuote](https://biquote.io/docs/) supplies indicative prices. Its [terms](https://biquote.io/terms.html) include upstream restrictions and no uptime guarantee. Your broker may quote different prices.

Connect an R StocksTrader demo
------------------------------

Only for your own account, open [Checkup](https://tradingrail.com/#journal) and select Private sync. The public tools work without this step. Create a fresh token under [Settings → API integration](https://help.stockstrader.com/en/support/solutions/articles/33000290140-how-to-gain-access-to-the-api) using a dedicated demo-only login. The token may have trading permissions. Never share it in chat or use a live account token. If exposed, invalidate it using the broker’s [logout instructions](https://help.stockstrader.com/en/support/solutions/articles/33000294486-guide-to-stockstrader-api-error-codes).

Select an enabled demo account and choose 7, 30 or 90 days. Import opens Checkup with settled deals. The form sends the token directly to StocksTrader via two read-only API paths. Cloudflare serves the form and never needs a broker secret. The connector forgets the token on success, error, close or timeout. Reconnect to refresh. Clear data removes the imported ledger from the workspace.

The hosted site keeps the quote screen, demo connection and private review separate. The downloadable HTML keeps the dated ECB snapshot and local imports. It has no online connection controls.

Review your trading history
---------------------------

[Open Checkup](https://tradingrail.com/#journal) and choose Import trades. You can also use Review my trades from the home page. Start with a closed-positions CSV, an English MT5 Positions report or an MT4 Detailed Statement in one account currency. Use the With charges example for the itemized CSV format. All processing happens in your browser.

![Personal trade checkup using synthetic positions](docs/checkup.png)

Select an entry window to see the net result of positions opened then. Size cap lets you compare the effects on losing and winning trades separately. Charges shows reported commissions, fees and overnight financing. Net-only files cannot provide this breakdown.

Select a column or use the arrow keys below it. Open the trade count to jump to the contributing rows, ordered by absolute impact. Choose one to inspect its position ID, timestamps and earlier trades in the same instrument. Trade CSV includes identifiers and the selected group’s evidence. Keep that file private.

Check a position
----------------

Choose a currency pair, direction and size in base units. Pick a holding period of 1, 5, 10 or 20 ECB publication intervals. Select a bar or use the arrow keys to inspect its dates and values. Worst, Best and Latest jump directly to those windows. Change the loss threshold to see how often the historical change reached that level. Overlapping windows are related observations. Counts do not predict future losses.

The public site checks the [free European Central Bank reference history](https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml) on the server, using an hourly cache. Source data is provided by the European Central Bank. TradingRail calculates cross rates and changes. The chart shows the actual latest observation date. The download and local build use a dated saved copy. [ECB reuse terms](https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html) apply to its data.

Measure your broker's spreads
-----------------------------

In MT5 Market Watch open Symbols, select Ticks, choose dates and use Request, then Export. Open MT5 spreads in TradingRail and choose the file. Enter the broker clock offset in minutes east of UTC, the missing symbol if needed and the number of base units. Split files when the offset changes. The export needs unique millisecond timestamps with complete bid and ask values.

Inspect hourly medians and 95th percentiles. An hour with a single quote is weak evidence. Check the observation counts and the broker's contract specification before interpreting the base-unit estimate. The spread review stays on this device and is cleared when closed.

The other workspaces open with labelled synthetic examples. Use your own local files to replace them.

![SignalProof showing the cost of execution on synthetic gold data](docs/signalproof.png)

Try the comparison
------------------

1. Open SignalProof. In the synthetic gold example, 126 of 128 signals have a score. The modeled gross of +57.35R becomes +44.75R after costs. One R is the planned entry-to-stop distance.
   Drag the picture or move the spread to see what is left at each cost. Over time shows the running net at any exit: drag it or use the arrow keys, then Enter or Inspect opens the signal. TradingRail keeps the same scored signal selected across cost changes when available.

2. Select Try 2× spread & slippage. The simulation changes the spread from 1.2 to 2.4 basis points and slippage from 0.4 to 0.8 basis points per side. Net becomes +36.69R. These numbers describe this example only.
3. Open the comparison. Wider spreads move some simulated exits, so even the result before costs can change. Inspect the original and tested values for the same signal. Restore original returns to the prior settings.
4. Choose Test my signals, or drop the price history and signals onto the chart. Review the file assignments and clock settings before submitting. The form includes example files. Clear workspace removes imported records from the app. If you change a selection as a file is being read, submit again to confirm the new set.

How to run the source
---------------------

Use Node.js 22.13 or newer. The required browser modules are included. No package installation is required.

    npm start

Open http://127.0.0.1:4173 in your browser. To build a self-contained copy, run the command below and open dist/TradingRail.html.

    npm run build

For the hosted version run `npm run build:hosted` in a clean checkout. Only the allowlisted public assets (`index.html`, `demo/index.html`, `quotes/index.html`, `og.png`, `robots.txt`, `sitemap.xml`, `llms.txt`) in dist/public are served by the Worker in edge/wrangler.toml. Use the Worker to preview the sandbox, security headers and routes. The default local server intentionally serves only the offline workspace.

Lite uses flat charts throughout the workspace. It works with keyboard navigation, has a dated exit selector and leaves out the 3D choices. To start in this mode, add ?lite=1 before the route fragment.

TradingRail keeps the original 0.1 calculation method and `holygrail/0.1` report identifier. This keeps previously exported reports verifiable.

Six tools
---------

| Tool | What it answers | What to bring |
| --- | --- | --- |
| FX exposure | How much did an exposure change over real historical windows? | ECB daily rates included. Optional MT5 ticks for a separate spread check |
| SignalProof | Which signals had an entry after publication, and which are uncertain? | One market's candles or bid/ask ticks plus signal CSV or a supported Telegram Desktop JSON export |
| Strategy Lab | Do the results hold up in a later period, after costs or in another market regime? | Candles for built-in rules, or prices with your own signal history |
| TraderDNA | Which trades contributed to a result by entry time, size cap or reported charge? | Completed trades in CSV, an English MT5 Positions report or an MT4 Detailed Statement |
| CopyRisk | Did the closed balance hide open losses? | Time-aligned equity, balance and external cash flows |
| MarketReplay | What would I do before the next observation? | Candle or tick history for a simulated session |

Strategy Lab offers a range breakout, a breakout fade and a moving mean crossover. Supply the output of a custom rule as a signals file. The app does not execute uploaded strategy code. MarketReplay takes practice orders only.

Reproduce a result
------------------

Save a PNG for a visual summary or choose Save JSON for a reproducible report. Counts only changes the image. The JSON retains the full aggregates and fingerprint. The same view, data and parameters should reproduce the report. Detailed CSV and print views include individual outcomes. Review them before sharing.

    node audit.js --demo XAUUSD
    node audit.js --prices quotes.csv --signals signals.csv
    node audit.js --prices bars.csv --view lab --rule breakout --length 12
    node audit.js --demo XAUUSD --verify tradingrail-signals.json
    node audit.js --help

The verification command returns exit code 2 on a mismatch. Windows PowerShell users saving output should use UTF-8 to preserve JSON text. The browser download is ready to verify directly.

Check existing public records
-----------------------------

Open Public records in the sidebar or phone menu. Try an edit to the synthetic archive or cost examples. Choose Check my files to use saved JSON exports. For a fresh read, these optional CLI commands contact the listed public services. They send no local files.

    node records.js clasig --live
    node records.js clasig --live --timing
    node records.js tradeclaw --live --pair XAUUSD --month 2026-11

Clasig checks every event and the full archive fingerprint. The optional timing comparison requests OKX BTC/USDT candles to check whether a first level touch preceded publication. TradeClaw reconciles the public gross result and modeled charges for each included row. Public archives change and the available window can be incomplete. See the [reproduction notes](docs/verification.md) for a dated example and limitations.

Before interpreting a chart
---------------------------

1R is one planned entry-to-stop distance. A sum of R does not represent account return. Bid/ask ticks include the observed spread. OHLC files must describe midpoint candles. Fees, slippage, rollover and missing prices can materially affect outcomes. The software does not model all of these costs. It keeps unresolved signals visible.

The included examples use artificial paths. No result establishes a profitable strategy, a safe account, an independently verified publication time or actual fills. This is research software. Past and simulated outcomes cannot predict future returns.

[Design brief](docs/PROMPT.md) · [How the pictures are drawn](docs/graphics.md) · [File formats and methodology](docs/methodology.md) · [How to contribute](CONTRIBUTING.md) · [MIT license](LICENSE)

Run the test suite with npm test. The license covers this software. Third-party datasets and user files keep their own terms.


## Who runs this

I'm Naim Katiman. I work at a forex broker, in client and introducing broker (IB) relations. TradingRail is my own open source project. The Open Broker Spread Index ranks every broker by the same published rule, and anyone can check the receipts behind it.

## More free trading tools

From the same author: each one starts with one command, with no API key or account.

- [Mini Bloomberg](https://github.com/naimkatiman/mini-bloomberg): a 3D market terminal you run in one command, no keys
- [TradeClaw](https://github.com/naimkatiman/tradeclaw): audit a Telegram signal channel before you pay for it
- [Holy Grail](https://github.com/naimkatiman/holygrail): replay published signals in your browser at the price you could act on
- [Mini Hedge Fund](https://github.com/naimkatiman/mini-hedge-fund): paper-trade simple strategies against buy-and-hold on live prices

All five on one page: [naimkatiman.github.io/trading](https://naimkatiman.github.io/trading/)
