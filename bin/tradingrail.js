#!/usr/bin/env node
import '../lib/node-version.js'
import { readFile, stat, mkdir, writeFile, access } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { isZip, freqtradeFromZip } from '../lib/zip.js'
import { decode, FILE_LIMIT, number, readMarket, table } from '../lib/files.js'
import { ZIP_MESSAGE, convertTradeList, TRADE_LIST_LABELS, priceFileSymbol } from '../lib/trade-lists.js'
import { tradeSummary, tradeSharpeSentence } from '../lib/trade-summary.js'
import { randomHolds, holdsSentence, marketMove } from '../lib/random-holds.js'
import { clockCheck, clockSentence, costInExport } from '../lib/clock-check.js'
import { example, template, templates } from '../lib/examples.js'
import { loadFiles, available } from '../lib/workspace.js'
import { report, checkReport } from '../lib/reports.js'
import { spreadStats } from '../lib/spreads.js'
import { buildSpreadReceipt, verifySpreadReceipt, aggregateSpreadIndex } from '../lib/spread-index.js'
import { startMcpServer, startMcpHttpServer } from '../mcp.js'
import { peekCheck, peekText, suggestCuts } from '../lib/peek.js'
import { priceLines, cutPrices, allPrices, cutsAtSignals, combinePeeks } from '../lib/peek-run.js'
import { readSignals } from '../lib/inputs.js'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename } from 'node:path'
import { extractTelegram, extractedCsv, SKIP_REASONS } from '../lib/telegram-extract.js'
import { beatRandom, unseenSharpe } from '../lib/beat-random.js'
import { sharpeSentence } from '../lib/sharpe-gate.js'
import { randomSentence } from '../lib/random-entries.js'
import { formatAuditText, formatAuditMarkdown, formatIndexMarkdown } from '../lib/cli-format.js'
import { edgeSentence } from '../lib/edge.js'
import { appendFile } from 'node:fs/promises'

const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))

const usage = `TradingRail v${pkg.version} · local execution-cost verification, spread index & MCP server

Usage:
  tradingrail init [--kind signals|trades|peek] [--dir <path>] [--force]
                                        Add a CI workflow and sample files to a strategy repo: a cost
                                        gate on signals, a check on backtest trades, or a look-ahead run
  tradingrail template <kind> [SYMBOL]  Print a synthetic sample file (${Object.keys(templates).join(', ')})
  tradingrail telegram <result.json> [--symbol SYM] [--target first|last] [--zone skip|first|mid]
                                        Turn a Telegram Desktop channel export into a signal CSV to review
  tradingrail peek --full <a.csv> --cut <b.csv> --cut-at <time> [--grace <min>]
                                        Catch signals that used prices from the future (exit 3);
                                        --cut-at is the last price time in the shortened run.
                                        "peek --suggest --full <a.csv>" picks good cut times
  tradingrail peek --run "<command>" --prices <file> [--cuts 2]
                                        Run your own strategy on full and shortened prices and
                                        compare. It reads $TRADINGRAIL_PRICES and writes signals
                                        CSV to $TRADINGRAIL_SIGNALS. Cuts fall on the full run's
                                        own signal bars. --grace <min> ignores signals that close
                                        to the cut, for a rule that skips a forming bar, but also
                                        hides next-bar peeks
  tradingrail audit [options]           Replay signals, stress strategies, or check reports (+ CI gates)
  tradingrail spreads [options]         Measure observed MT5/tick spreads by UTC hour or emit a signed receipt
  tradingrail index verify <files...>   Verify tradingrail-spread/0.1 receipts
  tradingrail index merge <files...>    Verify and aggregate receipts into the Open Broker Spread Index
                                        (add --format markdown for a leaderboard table)
  tradingrail records <source> [...]    Verify Clasig or TradeClaw public research records
  tradingrail mcp [--all]               Start the zero-dependency stdio MCP server for AI agents
                                        (five tools; --all adds stress, verify and Telegram tools)
  tradingrail mcp --http [--port 8787] [--host 127.0.0.1] [--no-paths] [--origin <url>]
                                        The same server at http://host:port/mcp (Streamable HTTP).
                                        Off loopback it refuses file paths; pass contents as text

Inputs for "tradingrail audit" (or --demo XAUUSD|BTCUSDT for synthetic data):
  --prices <file>                       Candles or bid/ask ticks (CSV, TSV or MT5 export)
  --signals <file>                      Signal CSV or Telegram Desktop JSON export; needs --prices
  --trades <file>                       Closed trades: trades CSV, MT5 Positions or MT4 Detailed
                                        Statement HTML, TradingView "List of trades" CSV, freqtrade
                                        backtest result (.json or .zip), backtesting.py
                                        stats['_trades'] CSV or vectorbt records_readable CSV
  --symbol <SYM>                        Market for a TradingView, backtesting.py or vectorbt list
  --strategy <name>                     Strategy inside a freqtrade result that holds several
  --offset <minutes>                    Clock of the files in minutes east of UTC (default 0)
  --spread, --slip, --fee, --delay      Cost and delay assumptions for signals and lab views
  --view <signals|lab|journal|risk>     Report to run (chosen from the inputs when left out)

CI gate options for "tradingrail audit":
  --fail-if-net-lte <R>                 Exit code 3 if after-cost net result <= R
  --fail-if-expectancy-lte <R>          Exit code 3 if net expectancy per signal <= R
                                        (per trade, in account currency, for closed trades)
  --fail-if-cost-share-gte <pct>        Exit code 3 if modeled costs consume >= pct% of positive gross R
  --require-edge                        Exit code 3 unless the result is unlikely to be luck
  --beat-random                         Exit code 3 unless the signals beat random entries in the
                                        same market (removes a rising market's free profit). For
                                        closed trades, add --prices for the same market
  --min-sharpe <n>                      Exit code 3 unless the unseen part's Sharpe after costs is at
                                        least n a year and clearly above luck for --trials versions
                                        (works on signals and on closed trades)
  --trials <n>                          Versions you tried before keeping this one (default 1);
                                        more versions need more evidence
  --quiet                               Suppress report stdout
  --format <json|text|markdown>         Report output format (default json)
  --summary <file>                      Also append a Markdown summary (e.g. "$GITHUB_STEP_SUMMARY")

Spread options for "tradingrail spreads":
  --ticks <file>                        Bid/ask tick CSV/TSV export (up to 24 MiB)
  --symbol <SYM>                        Market symbol if missing from file
  --offset <minutes>                    Broker UTC offset in minutes east of UTC (default 0)
  --units <n>                           Base units for linear quote-currency cost (default 1)
  --receipt                             Emit a signed anonymized tradingrail-spread/0.1 JSON receipt
  --broker <name>                       Broker label (required with --receipt)
  --account <tier>                      standard|raw|ecn|pro|cent|other (default standard)`

async function readLocalText(path, allowZip = false) {
  const info = await stat(path)
  if (!info.isFile() || info.size > FILE_LIMIT) throw Error('Choose a regular file up to 24 MiB.')
  const bytes = await readFile(path)
  if (isZip(bytes)) {
    if (allowZip) return freqtradeFromZip(bytes)
    throw Error('This is a ZIP file. ' + ZIP_MESSAGE)
  }
  return decode(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
}

async function readLocalJson(path) {
  return JSON.parse((await readLocalText(path)).replace(/^\uFEFF/, ''))
}

// A gate that cannot apply to this input is a usage error (exit 1), not a failed strategy (exit 3).
class UsageError extends Error {}

function evaluateGates(doc, gates) {
  const failures = []
  const net = doc.view === 'journal' ? doc.results.net : doc.results.summary?.net
  const expectancy = doc.results.summary?.expectancy ?? doc.results.summary?.avg ?? doc.tradeSummary?.perTrade
  const gross = doc.results.summary?.gross
  const cost = doc.results.summary?.cost
  const traded = doc.view === 'journal'
  if (gates.netLte !== undefined) {
    if (!Number.isFinite(net)) throw new UsageError('--fail-if-net-lte needs a view with a net result.')
    if (net <= gates.netLte) failures.push(`Net result ${net.toFixed(4)} <= threshold ${gates.netLte}`)
  }
  if (gates.expectancyLte !== undefined) {
    if (!Number.isFinite(expectancy)) throw new UsageError('--fail-if-expectancy-lte needs signals, lab or closed trades.')
    if (expectancy <= gates.expectancyLte) failures.push(`Expectancy ${expectancy.toFixed(4)} <= threshold ${gates.expectancyLte}`)
  }
  if (gates.costShareGte !== undefined) {
    if (!Number.isFinite(gross) || !Number.isFinite(cost)) throw new UsageError('--fail-if-cost-share-gte needs signals or lab view, where costs are modelled.')
    if (gross > 0) {
      const share = (cost / gross) * 100
      if (share >= gates.costShareGte) failures.push(`Modeled cost share ${share.toFixed(2)}% >= threshold ${gates.costShareGte}%`)
    }
  }
  if (gates.beatRandom) {
    const holds = doc.tradeSummary?.randomTrades
    if (doc.beatRandom) { if (doc.beatRandom.status !== 'beats') failures.push(randomSentence(doc.beatRandom)) }
    else if (holds) {
      // On files kept on different clocks the random-trade result means nothing, so it cannot pass.
      if (doc.tradeSummary.clock && doc.tradeSummary.clock.status !== 'match') failures.push(clockSentence(doc.tradeSummary.clock))
      else if (holds.status !== 'beats') failures.push(holdsSentence(holds))
    }
    else throw new UsageError(traded ? '--beat-random on a trade list needs --prices with candles for the same market.' : '--beat-random needs signals or lab view.')
  }
  if (gates.minSharpe !== undefined) {
    const gate = doc.tradeSummary?.sharpeGate
    if (doc.sharpeGate) { if (doc.sharpeGate.status !== 'pass') failures.push(sharpeSentence(doc.sharpeGate)) }
    else if (gate) { if (gate.status !== 'pass') failures.push(tradeSharpeSentence(gate)) }
    else throw new UsageError('--min-sharpe needs signals, lab or closed trades.')
  }
  if (gates.requireEdge) {
    if (!doc.evidence) throw new UsageError(traded ? '--require-edge needs signals with stops and prices; a trade list has no stops. Use --beat-random with --prices or --min-sharpe instead.' : '--require-edge needs signals or lab view.')
    if (doc.evidence.status !== 'proven') failures.push(edgeSentence(doc.evidence))
  }
  return failures
}

async function runAudit(args) {
  const kinds = ['prices', 'signals', 'trades', 'equity']
  const numeric = [
    'offset', 'interval', 'gap', 'delay', 'minutes', 'spread', 'slip', 'fee',
    'length', 'stopBps', 'reward', 'fraction', 'riskPct', 'trials',
    'fail-if-net-lte', 'fail-if-expectancy-lte', 'fail-if-cost-share-gte', 'min-sharpe'
  ]
  const text = /** @type {const} */ ({ type: 'string', multiple: false })
  const { values: v } = parseArgs({
    args,
    allowPositionals: false,
    options: {
      help: { type: 'boolean', short: 'h' },
      quiet: { type: 'boolean', short: 'q' },
      'require-edge': { type: 'boolean' }, 'beat-random': { type: 'boolean' }, trials: text,
      format: text, summary: text,
      prices: text, signals: text, trades: text, equity: text, view: text, rule: text, symbol: text, demo: text, verify: text,
      strategy: text,
      offset: text, interval: text, gap: text, delay: text, minutes: text, spread: text, slip: text, fee: text,
      length: text, stopBps: text, reward: text, fraction: text, riskPct: text,
      'fail-if-net-lte': text, 'fail-if-expectancy-lte': text, 'fail-if-cost-share-gte': text, 'min-sharpe': text
    }
  })
  if (v.help) return console.log(usage)
  if (v.demo && kinds.some(k => v[k])) throw Error('Choose synthetic data or files.')
  const format = v.format ?? 'json'
  if (!['json', 'text', 'markdown'].includes(format)) throw Error('Use --format json, text or markdown.')
  const params = {}
  for (const key of numeric) if (v[key] !== undefined) params[key] = number(v[key], key)
  const files = {}
  for (const k of kinds) if (v[k]) files[k] = await readLocalText(v[k], k === 'trades')
  if (v.strategy && !v.trades) throw Error('Use --strategy with a freqtrade result passed as --trades.')
  let fills = null, listMarket = null
  if (files.trades) {
    const list = convertTradeList(files.trades, { symbol: v.symbol, filename: v.trades, strategy: v.strategy }, table)
    if (list) {
      files.trades = list.csv
      fills = list.fills
      listMarket = list.market
      if (!v.quiet) console.error(`Read ${list.trades} closed trades from a ${TRADE_LIST_LABELS[list.kind]}${list.strategy ? ` (${list.strategy})` : ''}.${list.note ? ' ' + list.note : ''}`)
    }
  }
  const data = v.demo ? example(v.demo) : loadFiles(files, { symbol: v.symbol ?? (v.prices && priceFileSymbol(v.prices)) ?? listMarket ?? undefined, offset: params.offset, interval: (params.interval ?? 0) * 1000 })
  const view = v.view || (data.trades.length && !data.signals.length && !v.rule ? 'journal' : Object.keys(available(data)).find(k => available(data)[k]))
  if (!['signals', 'lab', 'journal', 'risk'].includes(view)) throw Error('Choose a supported report view. Practice requires the browser.')
  if (v.rule && view !== 'lab') throw Error('Use --view lab for built-in strategies.')
  const costs = {}
  for (const key of ['spread', 'slip', 'fee', 'minutes', 'delay', 'gap']) if (key in params) costs[key] = params[key]
  // A trade list's net already holds what the broker or backtester charged. A cost flag here would
  // change nothing, and an answer that looks costed but is not is the worst kind of wrong.
  if (view === 'journal' && Object.keys(costs).length) {
    const flags = Object.keys(costs).map(k => '--' + k).join(', ')
    throw Error(`${flags} ${Object.keys(costs).length > 1 ? 'model' : 'models'} costs when replaying signals. A trade list's net results already include the costs that were charged, so ${Object.keys(costs).length > 1 ? 'they' : 'it'} would change nothing. Drop ${Object.keys(costs).length > 1 ? 'them' : 'it'}, or pass --signals with --prices to replay with your own costs.`)
  }
  const controls = { ...params, costs, rule: v.rule ?? (data.signals.length ? 'import' : 'breakout') }
  const doc = await report(view, data, controls)
  if (v.verify) {
    const check = await checkReport((await readLocalText(v.verify)).replace(/^\uFEFF/, ''), doc)
    if (!v.quiet) console.log(check.reason)
    if (!check.ok) process.exitCode = 2
    return
  }
  // Beside the digest, like the luck test. Computed when asked for or shown to a person.
  if (v['beat-random'] || format !== 'json' || v.summary) {
    const compared = beatRandom(view, data, controls)
    if (compared) doc.beatRandom = compared
  }
  if (params['min-sharpe'] !== undefined || format !== 'json' || v.summary) {
    const gate = unseenSharpe(view, data, controls, params['min-sharpe'] ?? 1.5)
    if (gate) doc.sharpeGate = gate
  }
  if (view === 'journal') {
    doc.tradeSummary = tradeSummary(data.trades, { minSharpe: params['min-sharpe'] ?? 1.5, trials: params.trials ?? 1, fraction: params.fraction ?? 0.3, gated: params['min-sharpe'] !== undefined })
    const inside = costInExport(data.trades, fills)
    if (inside) doc.tradeSummary.costInExport = inside
    if (data.market) {
      doc.tradeSummary.randomTrades = randomHolds(data.trades, data.market)
      doc.tradeSummary.market = marketMove(data.trades, data.market)
      doc.tradeSummary.clock = clockCheck(data.trades, fills, data.market)
    }
  }
  const failures = evaluateGates(doc, {
    netLte: params['fail-if-net-lte'],
    expectancyLte: params['fail-if-expectancy-lte'],
    costShareGte: params['fail-if-cost-share-gte'],
    requireEdge: v['require-edge'],
    beatRandom: v['beat-random'],
    minSharpe: params['min-sharpe']
  })
  if (!v.quiet) {
    if (format === 'text') console.log(formatAuditText(doc, failures))
    else if (format === 'markdown') console.log(formatAuditMarkdown(doc, failures))
    else console.log(JSON.stringify(doc, null, 2))
  }
  if (v.summary) await appendFile(v.summary, formatAuditMarkdown(doc, failures) + '\n')
  if (failures.length) {
    // The text and Markdown reports already list each failure; JSON readers get them here.
    const shown = !v.quiet && format !== 'json'
    console.error(shown ? `TradingRail check failed: ${failures.length === 1 ? 'one check' : failures.length + ' checks'} did not pass, listed above.` : 'TradingRail check failed: ' + failures.join('; '))
    process.exitCode = 3
  }
}

async function runSpreads(args) {
  const text = /** @type {const} */ ({ type: 'string', multiple: false })
  const { values: v } = parseArgs({
    args,
    allowPositionals: false,
    options: {
      help: { type: 'boolean', short: 'h' },
      receipt: { type: 'boolean' },
      ticks: text,
      symbol: text,
      offset: text,
      units: text,
      broker: text,
      account: text
    }
  })
  if (v.help) return console.log(usage)
  if (!v.ticks) throw Error('Supply --ticks <file> pointing to a bid/ask tick CSV or TSV export.')
  const offset = v.offset !== undefined ? number(v.offset, 'offset') : 0
  const units = v.units !== undefined ? number(v.units, 'units') : 1
  const raw = await readLocalText(v.ticks)
  const market = readMarket(raw, { symbol: v.symbol, offset })
  if (v.symbol && market.symbol !== v.symbol.trim().toUpperCase()) {
    throw Error('Entered symbol differs from the tick file.')
  }
  if (v.receipt) {
    const receipt = await buildSpreadReceipt(market, {
      broker: v.broker,
      accountType: v.account || 'standard',
      symbol: v.symbol || market.symbol
    })
    console.log(JSON.stringify(receipt, null, 2))
    return
  }
  const stats = spreadStats(market, units)
  console.log(JSON.stringify({
    symbol: market.symbol,
    fromDate: new Date(market.bars[0].t).toISOString().slice(0, 10),
    toDate: new Date(market.bars.at(-1).t).toISOString().slice(0, 10),
    units,
    ...stats
  }, null, 2))
}

async function runIndex(args) {
  const [action, ...rest] = args
  const paths = []
  let format = 'json'
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--format') format = rest[++i]
    else if (rest[i].startsWith('--format=')) format = rest[i].slice(9)
    else paths.push(rest[i])
  }
  if (!['json', 'markdown'].includes(format)) throw Error('Use --format json or markdown.')
  if (!action || action === '--help' || action === '-h') return console.log(usage)
  if (!['verify', 'merge'].includes(action)) throw Error('Use "tradingrail index verify <files...>" or "tradingrail index merge <files...>".')
  if (!paths.length) throw Error('Supply one or more tradingrail-spread/0.1 JSON receipt files.')
  const docs = []
  for (const path of paths) docs.push(await readLocalJson(path))
  if (action === 'verify') {
    const verified = []
    for (let i = 0; i < docs.length; i++) {
      verified.push({ file: paths[i], ...(await verifySpreadReceipt(docs[i])) })
    }
    console.log(JSON.stringify({ ok: true, count: verified.length, receipts: verified }, null, 2))
    return
  }
  const index = await aggregateSpreadIndex(docs)
  console.log(format === 'markdown' ? formatIndexMarkdown(index).trimEnd() : JSON.stringify(index, null, 2))
}

const WORKFLOW = `# Added by "tradingrail init". Fails the build when the strategy loses after costs.
# Replace the sample files in tradingrail/ with your own candles and signals, then tune the costs.
name: TradingRail cost gate
on:
  push:
  pull_request:
jobs:
  cost-gate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: naimkatiman/tradingrail@main
        with:
          prices: tradingrail/prices.csv
          signals: tradingrail/signals.csv
          spread: '1.2'    # round-trip spread in basis points
          slip: '0.4'      # per-side slippage in basis points
          fee: '0.5'       # round-trip fee in basis points
          fail-if-net-lte: '0'
          # beat-random fails signals that do no better than random entries in the same market.
          # require-beat-random: 'true'
          # min-sharpe fails a Sharpe below the bar on the unseen 30% (needs 60+ days of signals).
          # min-sharpe: '1.5'
          # trials: '1'        # how many versions you tried before keeping this one
`

const TRADES_WORKFLOW = `# Added by "tradingrail init --kind trades". Fails the build when the backtest's trades lose money.
# Replace tradingrail/trades.csv with your own export: a TradingView "List of trades" CSV, a
# freqtrade result (.json or .zip), a backtesting.py or vectorbt trade list, or an MT5/MT4 report.
name: TradingRail trade check
on:
  push:
  pull_request:
jobs:
  trade-check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: naimkatiman/tradingrail@main
        with:
          trades: tradingrail/trades.csv
          fail-if-net-lte: '0'
          # symbol: BTCUSDT    # for TradingView, backtesting.py or vectorbt lists that do not name it
          # min-sharpe fails a Sharpe below the bar on the later 30% of trades (needs 30+ trades over 60+ days).
          # min-sharpe: '1.5'
          # trials: '1'
`

const PEEK_WORKFLOW = `# Added by "tradingrail init --kind peek". Fails the build when the strategy reads future prices.
# Point peek-command at your own strategy: it reads prices from $TRADINGRAIL_PRICES and writes a
# signal CSV to $TRADINGRAIL_SIGNALS. tradingrail/strategy.mjs is a working example to copy from.
name: TradingRail look-ahead check
on:
  push:
  pull_request:
jobs:
  look-ahead:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      # Set up your strategy's language here, for example actions/setup-python, and install its packages.
      - uses: naimkatiman/tradingrail@main
        with:
          prices: tradingrail/prices.csv
          peek-command: node tradingrail/strategy.mjs
          # peek-cuts: '3'
`

async function exists(path) {
  try { await access(path); return true } catch { return false }
}

async function runInit(args) {
  const { values: v } = parseArgs({ args, allowPositionals: false, options: {
    help: { type: 'boolean', short: 'h' }, force: { type: 'boolean' }, dir: { type: 'string' }, kind: { type: 'string' }
  } })
  if (v.help) return console.log(usage)
  const kind = v.kind ?? 'signals'
  if (!['signals', 'trades', 'peek'].includes(kind)) throw Error('Use --kind signals, trades or peek.')
  const root = v.dir ?? process.cwd()
  const workflow = join(root, '.github', 'workflows', 'tradingrail.yml')
  const files = kind === 'trades' ? [
    [workflow, TRADES_WORKFLOW],
    [join(root, 'tradingrail', 'trades.csv'), template('trades')]
  ] : kind === 'peek' ? [
    [workflow, PEEK_WORKFLOW],
    [join(root, 'tradingrail', 'prices.csv'), template('prices')],
    [join(root, 'tradingrail', 'strategy.mjs'), await readFile(new URL('../examples/peek-strategy.mjs', import.meta.url), 'utf8')]
  ] : [
    [workflow, WORKFLOW],
    [join(root, 'tradingrail', 'prices.csv'), template('prices')],
    [join(root, 'tradingrail', 'signals.csv'), template('signals')]
  ]
  const taken = []
  for (const [path] of files) if (await exists(path)) taken.push(relative(root, path))
  if (taken.length && !v.force) throw Error('Already exists: ' + taken.join(', ') + '. Re-run with --force to overwrite.')
  for (const [path, body] of files) {
    await mkdir(join(path, '..'), { recursive: true })
    await writeFile(path, body)
  }
  const tryIt = {
    signals: ['  npx -y github:naimkatiman/tradingrail audit --prices tradingrail/prices.csv --signals tradingrail/signals.csv --format text',
      '', 'Then replace them with your own candles and signals, commit, and push.'],
    trades: ['  npx -y github:naimkatiman/tradingrail audit --trades tradingrail/trades.csv --format text',
      '', 'Then replace trades.csv with your own backtest export, commit, and push.'],
    peek: ['  npx -y github:naimkatiman/tradingrail peek --run "node tradingrail/strategy.mjs" --prices tradingrail/prices.csv',
      '', 'Then set peek-command in the workflow to your own strategy, commit, and push.']
  }[kind]
  console.log([
    'Added:',
    ...files.map(([path]) => '  ' + relative(root, path)),
    '',
    'The sample files are synthetic gold data. Try them now:',
    ...tryIt,
    'If your .gitignore skips *.csv, add: !tradingrail/*.csv'
  ].join('\n'))
}

async function runTelegram(args) {
  const { values: v, positionals } = parseArgs({ args, allowPositionals: true, options: {
    help: { type: 'boolean', short: 'h' }, symbol: { type: 'string' }, target: { type: 'string' }, zone: { type: 'string' }
  } })
  if (v.help) return console.log(usage)
  if (positionals.length !== 1) throw Error('Supply one Telegram Desktop export, e.g. tradingrail telegram result.json > signals.csv')
  const { rows, considered, skipped } = extractTelegram(await readLocalText(positionals[0]), {
    symbol: v.symbol, target: v.target ?? 'first', zone: v.zone ?? 'skip'
  })
  process.stdout.write(extractedCsv(rows))
  const lines = [`Extracted ${rows.length} of ${considered} messages that mention BUY or SELL.`]
  for (const [key, count] of Object.entries(skipped)) if (count) lines.push(`  skipped ${count}: ${SKIP_REASONS[key]}`)
  if (skipped.zone) lines.push('  Entry zones are skipped by default. Add --zone first or --zone mid to choose a price.')
  if (skipped.noSymbol) lines.push('  For a single-market channel, add --symbol XAUUSD (or the market it trades).')
  lines.push('Review the CSV, then: tradingrail audit --prices <candles.csv> --signals <this.csv> --format text')
  console.error(lines.join('\n'))
}

async function runPeek(args) {
  const { values: v } = parseArgs({ args, allowPositionals: false, options: {
    help: { type: 'boolean', short: 'h' }, full: { type: 'string' }, cut: { type: 'string' }, 'cut-at': { type: 'string' },
    grace: { type: 'string' }, offset: { type: 'string' }, format: { type: 'string' }, summary: { type: 'string' },
    suggest: { type: 'boolean' }, run: { type: 'string' }, prices: { type: 'string' }, cuts: { type: 'string' },
    timeout: { type: 'string' }, symbol: { type: 'string' }
  } })
  if (v.help) return console.log(usage)
  if (v.run !== undefined) return runPeekCommand(v)
  if (v.suggest) {
    if (!v.full) throw Error('Give --full <signals from the full prices>.')
    const cuts = suggestCuts(await readLocalText(v.full), { offset: v.offset === undefined ? 0 : number(v.offset, 'offset') })
    return console.log([
      'Rerun your strategy on prices that end at each of these times (keep that bar, drop every later one),',
      'then compare each run with --cut-at set to the same time:', '', ...cuts.map(c => '  ' + c)
    ].join('\n'))
  }
  if (!v.full || !v.cut) throw Error('Give --full <signals from the full prices> and --cut <signals from the shortened prices>.')
  const format = v.format ?? 'text'
  if (!['json', 'text'].includes(format)) throw Error('Use --format text or json.')
  const result = peekCheck(await readLocalText(v.full), await readLocalText(v.cut), {
    cutAt: v['cut-at'],
    graceMinutes: v.grace === undefined ? 0 : number(v.grace, 'grace'),
    offset: v.offset === undefined ? 0 : number(v.offset, 'offset')
  })
  console.log(format === 'json' ? JSON.stringify(result, null, 2) : peekText(result))
  if (v.summary) await appendFile(v.summary, '```text\n' + peekText(result) + '\n```\n')
  if (result.verdict === 'peeks') process.exitCode = 3
}

// Run the user's own strategy command on the full prices and on shortened copies, then compare.
async function runPeekCommand(v) {
  if (!v.run.trim()) throw Error('Give the command that writes your signals, for example --run "python strategy.py".')
  if (!v.prices) throw Error('Give --prices <file>: the prices your command reads.')
  if (v.full || v.cut || v['cut-at']) throw Error('With --run, TradingRail makes the runs itself. Leave out --full, --cut and --cut-at.')
  const format = v.format ?? 'text'
  if (!['json', 'text'].includes(format)) throw Error('Use --format text or json.')
  const offset = v.offset === undefined ? 0 : number(v.offset, 'offset')
  const graceMinutes = v.grace === undefined ? 0 : number(v.grace, 'grace')
  const timeout = (v.timeout === undefined ? 900 : number(v.timeout, 'timeout', 1, 86400)) * 1000
  const parsed = priceLines(await readLocalText(v.prices), { offset, symbol: v.symbol })
  const count = v.cuts === undefined ? 2 : number(v.cuts, 'cuts', 1, 10)
  if (!Number.isInteger(count)) throw Error('Use a whole number of cuts.')
  if (parsed.lines.length < 42) throw Error('The look-ahead run needs at least 42 prices.')
  const dir = await mkdtemp(join(tmpdir(), 'tradingrail-peek-'))
  const name = basename(v.prices)
  const run = async (label, text, when) => {
    const folder = join(dir, label)
    await mkdir(folder)
    const prices = join(folder, name), signals = join(folder, 'signals.csv')
    await writeFile(prices, text)
    const env = { ...process.env, TRADINGRAIL_PRICES: prices, TRADINGRAIL_SIGNALS: signals }
    const which = when ? `the prices cut at ${when}` : 'the full prices'
    console.error(`Running your strategy on ${which}…`)
    const res = spawnSync(v.run, { shell: true, env, stdio: ['ignore', 2, 2], timeout })
    if (res.error) throw Error(`The command could not run: ${res.error.message}`)
    if (res.status !== 0) throw Error(`The command exited with ${res.status ?? res.signal} on ${which}.`)
    try { return await readLocalText(signals) }
    catch { throw Error('The command wrote no signals. Write them as CSV to the path in $TRADINGRAIL_SIGNALS.') }
  }
  try {
    const full = await run('full', allPrices(parsed))
    let signalTimes = []
    try { signalTimes = readSignals(full, offset).signals.map(s => s.t) }
    catch (err) { throw Error('The signals from the full run could not be read: ' + err.message) }
    const runs = []
    for (const i of cutsAtSignals(parsed.times, signalTimes, count)) {
      const cutAt = new Date(parsed.times[i]).toISOString()
      const shortened = await run('cut-' + runs.length, cutPrices(parsed, i), cutAt)
      runs.push(peekCheck(full, shortened, { cutAt: parsed.times[i], graceMinutes, offset }))
    }
    const result = combinePeeks(runs)
    const text = runs.map(peekText).join('\n\n')
    console.log(format === 'json' ? JSON.stringify(result, null, 2) : text)
    if (v.summary) await appendFile(v.summary, '```text\n' + text + '\n```\n')
    if (result.verdict === 'peeks') process.exitCode = 3
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

function runTemplate(args) {
  const [kind, symbol = 'XAUUSD'] = args
  if (kind === '--help' || kind === '-h') {
    console.log(`Usage: tradingrail template <${Object.keys(templates).join('|')}> [XAUUSD|BTCUSDT]\n\nPrints a sample file with the columns each input needs.`)
    return
  }
  if (!kind || !(kind in templates)) throw Error('Choose a template: ' + Object.keys(templates).join(', ') + '.')
  if (!['XAUUSD', 'BTCUSDT'].includes(symbol)) throw Error('Sample symbols are XAUUSD and BTCUSDT.')
  process.stdout.write(template(kind, symbol))
}

function runRecords(args) {
  const script = fileURLToPath(new URL('../records.js', import.meta.url))
  const res = spawnSync(process.execPath, [script, ...args], { stdio: 'inherit' })
  if (res.error) throw res.error
  process.exitCode = res.status ?? 1
}

process.stdout.on('error', err => { if (err.code === 'EPIPE') process.exit(0); throw err })

async function main() {
  const [command, ...rest] = process.argv.slice(2)
  if (!command || command === '--help' || command === '-h') return console.log(usage)
  if (command === '--version' || command === '-v') return console.log(pkg.version)
  if (command === 'init') return runInit(rest)
  if (command === 'template') return runTemplate(rest)
  if (command === 'telegram') return runTelegram(rest)
  if (command === 'peek') return runPeek(rest)
  if (command === 'audit') return runAudit(rest)
  if (command === 'spreads') return runSpreads(rest)
  if (command === 'index') return runIndex(rest)
  if (command === 'records') return runRecords(rest)
  if (command === 'mcp') {
    const { values: v } = parseArgs({ args: rest, allowPositionals: false, options: {
      help: { type: 'boolean', short: 'h' }, http: { type: 'boolean' }, port: { type: 'string' }, host: { type: 'string' }, 'no-paths': { type: 'boolean' },
      origin: { type: 'string', multiple: true }, all: { type: 'boolean' }
    } })
    if (v.help) return console.log(usage)
    if (!v.http) {
      if (v.port || v.host || v['no-paths'] || v.origin) throw Error('--port, --host, --origin and --no-paths go with --http.')
      return startMcpServer(process.stdin, process.stdout, { all: Boolean(v.all) })
    }
    const port = v.port === undefined ? 8787 : number(v.port, 'port', 0, 65535)
    const host = v.host ?? '127.0.0.1'
    return startMcpHttpServer({ port, host, origins: v.origin ?? [], all: Boolean(v.all), ...(v['no-paths'] ? { allowPaths: false } : {}) })
  }
  throw Error(`Unknown command "${command}". Run "tradingrail --help" for usage.`)
}

main().catch(err => {
  // A system error says what was wrong in words a person or an agent can act on.
  if (err?.code === 'ENOENT') console.error(`No file or folder at ${JSON.stringify(err.path)}. Check the path, and that its folder exists, relative to ${JSON.stringify(process.cwd())}.`)
  else if (err?.code === 'EISDIR') console.error(`${JSON.stringify(err.path)} is a folder. Give the path of a file inside it.`)
  else if (err?.code === 'EACCES' || err?.code === 'EPERM') console.error(`No permission to read ${JSON.stringify(err.path)}.`)
  else console.error(err.message)
  process.exitCode = 1
})
