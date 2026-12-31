#!/usr/bin/env node
import { readFile, stat } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { isZip, freqtradeFromZip } from './lib/zip.js'
import { decode, FILE_LIMIT, readMarket, table } from './lib/files.js'
import { ZIP_MESSAGE, convertTradeList } from './lib/trade-lists.js'
import { tradeSummary, tradeSharpeSentence } from './lib/trade-summary.js'
import { randomHolds, holdsSentence } from './lib/random-holds.js'
import { example } from './lib/examples.js'
import { loadFiles, analyze } from './lib/workspace.js'
import { edgeSentence } from './lib/edge.js'
import { report, checkReport } from './lib/reports.js'
import { spreadStats } from './lib/spreads.js'
import { buildSpreadReceipt, verifySpreadReceipt, aggregateSpreadIndex, SPREAD_SCHEMA } from './lib/spread-index.js'
import { checkArchive, checkCosts } from './lib/records.js'
import { tradeReview } from './lib/trade-review.js'
import { beatRandom, unseenSharpe } from './lib/beat-random.js'
import { sharpeSentence } from './lib/sharpe-gate.js'
import { randomSentence } from './lib/random-entries.js'
import { peekCheck } from './lib/peek.js'
import { argumentProblems, explainError } from './lib/mcp-args.js'
import { extractTelegram, extractedCsv, SKIP_REASONS } from './lib/telegram-extract.js'

const pkg = JSON.parse(await readFile(new URL('./package.json', import.meta.url), 'utf8'))
const SUPPORTED_PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']

async function readLocalText(path, allowZip = false) {
  if (typeof path !== 'string' || !path.trim()) throw Error('File path must be a non-empty string.')
  const info = await stat(path)
  if (!info.isFile() || info.size > FILE_LIMIT) throw Error('Choose a regular file up to 24 MiB.')
  const bytes = await readFile(path)
  if (isZip(bytes)) {
    if (allowZip) return freqtradeFromZip(bytes)
    throw Error('This is a ZIP file. ' + ZIP_MESSAGE)
  }
  return decode(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
}

function asFiniteNumber(value, label) {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'number' || !Number.isFinite(value)) throw Error(`${label} must be a finite number.`)
  return value
}

function extractCosts(args) {
  const costs = {}
  for (const key of ['spread', 'slip', 'fee', 'minutes', 'delay', 'gap']) {
    const val = asFiniteNumber(args?.[key], key)
    if (val !== undefined) costs[key] = val
  }
  return costs
}

export const TOOLS = [
  {
    name: 'audit_signals',
    description: 'Replay time-stamped trading signals (CSV or Telegram Desktop JSON) against historical candles or bid/ask ticks with explicit spread, slippage, fee, and entry-delay modeling. Returns gross vs after-cost R, cost drag %, drawdown, a luck test (evidence.status is proven, unproven or losing; a positive net alone is not an edge), a comparison with random entries in the same market (beatRandom.status is beats, matches, losing or none), and a canonical holygrail/0.1 SHA-256 digest.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        demo: { type: 'string', enum: ['XAUUSD', 'BTCUSDT'], description: 'Use built-in synthetic demo dataset instead of local files/text.' },
        pricesPath: { type: 'string', description: 'Local file path to OHLC candle or bid/ask tick CSV/TSV.' },
        signalsPath: { type: 'string', description: 'Local file path to signal CSV or Telegram Desktop JSON export.' },
        pricesText: { type: 'string', description: 'Inline candle or tick CSV/TSV content (alternative to pricesPath).' },
        signalsText: { type: 'string', description: 'Inline signal CSV or Telegram Desktop JSON (alternative to signalsPath).' },
        symbol: { type: 'string', description: 'Symbol override when absent from price file.' },
        offset: { type: 'number', description: 'UTC offset in minutes east of UTC (default 0).' },
        interval: { type: 'number', description: 'Candle length in seconds (0 infers interval).' },
        spread: { type: 'number', description: 'Assumed round-trip spread in basis points (default 1.2).' },
        slip: { type: 'number', description: 'Assumed per-side slippage in basis points (default 0.4).' },
        fee: { type: 'number', description: 'Assumed round-trip fee in basis points (default 0.5).' },
        delay: { type: 'number', description: 'Entry publication delay in seconds (default 0).' },
        minutes: { type: 'number', description: 'Maximum holding window in minutes (default 240).' },
        gap: { type: 'number', description: 'Tick gap limit in seconds (default 60).' },
        failIfNetLte: { type: 'number', description: 'Optional CI gate threshold: flags gatePassed=false when net R <= value.' },
        failIfExpectancyLte: { type: 'number', description: 'Optional CI gate threshold: flags gatePassed=false when expectancy R <= value.' },
        requireEdge: { type: 'boolean', description: 'Optional CI gate: flags gatePassed=false unless the after-cost result is unlikely to be luck.' },
        trials: { type: 'integer', minimum: 1, maximum: 1000000, description: 'How many versions were tried before keeping this one (default 1). More versions need more evidence.' },
        requireBeatRandom: { type: 'boolean', description: 'Optional gate: gatePassed=false unless the signals beat random entries in the same market (beatRandom.status is beats).' },
        minSharpe: { type: 'number', minimum: 0, maximum: 20, description: 'Optional gate: gatePassed=false unless the unseen holdout Sharpe after costs is at least this a year and clearly above luck for trials versions (sharpeGate.status is pass). Fails on too little unseen data.' }
      }
    }
  },
  {
    name: 'stress_test_strategy',
    description: 'Stress-test built-in strategy rules (breakout, cross, reversion) or imported signals across out-of-sample holdout splits, cost multiples, regimes, seeded block-bootstrap ruin paths, a luck test (evidence.status is proven, unproven or losing), and a comparison with random entries in the same market (beatRandom.status). Set trials to the number of variants tried.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        demo: { type: 'string', enum: ['XAUUSD', 'BTCUSDT'] },
        pricesPath: { type: 'string' },
        signalsPath: { type: 'string' },
        pricesText: { type: 'string' },
        signalsText: { type: 'string' },
        symbol: { type: 'string' },
        offset: { type: 'number' },
        interval: { type: 'number' },
        rule: { type: 'string', enum: ['import', 'breakout', 'cross', 'reversion'] },
        length: { type: 'number' },
        stopBps: { type: 'number' },
        reward: { type: 'number' },
        fraction: { type: 'number', description: 'Out-of-sample holdout fraction (default 0.3).' },
        riskPct: { type: 'number', description: 'Risk per trade % for bootstrap stress paths (default 1).' },
        spread: { type: 'number' },
        slip: { type: 'number' },
        fee: { type: 'number' },
        delay: { type: 'number' },
        minutes: { type: 'number' },
        gap: { type: 'number' },
        trials: { type: 'integer', minimum: 1, maximum: 1000000, description: 'How many rules or settings were tried, counting this one (default 1).' }
      }
    }
  },
  {
    name: 'measure_broker_spreads',
    description: 'Compute observed nearest-rank median, P95, peak spreads, and UTC-hour distributions from an MT5 or CSV/TSV paired bid/ask tick export. Optionally emits a signed, anonymized tradingrail-spread/0.1 Open Broker Spread Index receipt.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        ticksPath: { type: 'string', description: 'Local path to paired bid/ask tick CSV/TSV export.' },
        ticksText: { type: 'string', description: 'Inline paired bid/ask tick CSV/TSV text.' },
        symbol: { type: 'string', description: 'Symbol if missing from tick file.' },
        offset: { type: 'number', description: 'Broker UTC offset in minutes east of UTC (default 0).' },
        units: { type: 'number', description: 'Base units for linear quote-currency cost estimate (default 1).' },
        emitReceipt: { type: 'boolean', description: 'If true, also emit a signed anonymized tradingrail-spread/0.1 receipt.' },
        broker: { type: 'string', description: 'Broker label (required when emitReceipt is true).' },
        accountType: { type: 'string', enum: ['standard', 'raw', 'ecn', 'pro', 'cent', 'other'] }
      }
    }
  },
  {
    name: 'audit_trade_journal',
    description: 'Run TraderDNA Checkup on closed positions to inspect net result, profit factor, drawdown, losing runs, entry-hour patterns, oversize/post-loss flags, charges and an unseen-data Sharpe check. Accepts a trades CSV, an English MT5 Positions or MT4 Detailed Statement HTML report, a TradingView Strategy Tester "List of trades" CSV (give symbol unless the file keeps TradingView\'s download name), a freqtrade backtest result JSON or ZIP (give strategy when it holds several), a backtesting.py stats["_trades"] CSV or a vectorbt records_readable CSV (give symbol for these two unless vectorbt names it). Results are in the account currency.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        demo: { type: 'string', enum: ['XAUUSD', 'BTCUSDT'] },
        tradesPath: { type: 'string', description: 'Local path to a trades CSV, MT5/MT4 HTML report, TradingView list of trades, freqtrade result (.json or .zip), backtesting.py or vectorbt trade list.' },
        tradesText: { type: 'string', description: 'Inline content of any of those files.' },
        symbol: { type: 'string', description: 'Market symbol for a TradingView, backtesting.py or vectorbt list that does not name it.' },
        pricesPath: { type: 'string', description: 'Optional: candles for the same market, to compare the trades with random trades of the same sides and lengths (randomTrades).' },
        pricesText: { type: 'string', description: 'Optional: inline candles for the same market.' },
        strategy: { type: 'string', description: 'Strategy name inside a freqtrade result that holds several.' },
        minSharpe: { type: 'number', description: 'Yearly Sharpe bar for the unseen-data check (default 1.5).' },
        trials: { type: 'number', description: 'Versions tried before keeping this one (default 1).' },
        offset: { type: 'number', description: 'UTC offset in minutes east of UTC (default 0). TradingView times are in the chart time zone.' }
      }
    }
  },
  {
    name: 'verify_public_record',
    description: 'Verify locally without network access: a tradingrail-spread/0.1 receipt, an array of spread receipts (returning an aggregated Open Broker Spread Index), a TradeClaw cost-field provenance export, a Clasig archive (root + pages), or a holygrail/0.1 report against current inputs.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['kind'],
      properties: {
        kind: { type: 'string', enum: ['spread_receipt', 'spread_index', 'tradeclaw', 'clasig', 'report'] },
        record: { description: 'Parsed JSON object (or array of receipts for spread_index).' },
        filePath: { type: 'string', description: 'Local JSON file path (alternative to record).' },
        pages: { type: 'array', description: 'Archive pages for kind="clasig".' },
        pair: { type: 'string', description: 'Optional pair filter for kind="tradeclaw".' },
        month: { type: 'string', description: 'Optional YYYY-MM UTC month filter for kind="tradeclaw".' },
        demo: { type: 'string', enum: ['XAUUSD', 'BTCUSDT'], description: 'Synthetic baseline when verifying a holygrail/0.1 report.' },
        view: { type: 'string', enum: ['signals', 'lab', 'journal', 'risk'] }
      }
    }
  },
  {
    name: 'check_lookahead',
    description: 'Look-ahead check: compare signals a strategy produced on full prices with the signals it produced on prices cut after a known bar. Any signal at or before the cut that changed, vanished or appeared means the strategy used future prices. Returns verdict clean, peeks or none, with each differing signal.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['cutAt'],
      properties: {
        fullPath: { type: 'string', description: 'Signals CSV from the run on full prices.' },
        cutPath: { type: 'string', description: 'Signals CSV from the run on shortened prices.' },
        fullText: { type: 'string', description: 'Inline CSV (alternative to fullPath).' },
        cutText: { type: 'string', description: 'Inline CSV (alternative to cutPath).' },
        cutAt: { type: 'string', description: 'Time of the last price kept in the shortened run (ISO or YYYY-MM-DD HH:mm:ss).' },
        graceMinutes: { type: 'number', description: 'Ignore signals this many minutes before the cut (default 0).' },
        offset: { type: 'number', description: 'Signal file clock offset in minutes east of UTC (default 0).' }
      }
    }
  },
  {
    name: 'extract_telegram_signals',
    description: 'Turn a Telegram Desktop channel export (result.json) into reviewable signal CSV rows: side, symbol, entry, stop loss and first or last take profit, with counts of skipped messages by reason. Show the rows to the user before passing the CSV to audit_signals as signalsText.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        filePath: { type: 'string', description: 'Local path to the Telegram Desktop JSON export.' },
        text: { type: 'string', description: 'Inline export JSON (alternative to filePath).' },
        symbol: { type: 'string', description: 'Symbol to assume when a message names none, for single-market channels.' },
        target: { type: 'string', enum: ['first', 'last'], description: 'Which take profit to score when a message lists several (default first).' },
        zone: { type: 'string', enum: ['skip', 'first', 'mid'], description: 'How to treat entry zones such as 2640-2636 (default skip).' }
      }
    }
  }
]

// Every tool reads local files or inline text and computes. None writes, deletes, places orders or
// goes online, so clients may run them without asking each time.
const TITLES = {
  audit_signals: 'Audit trading signals after costs',
  stress_test_strategy: 'Stress-test a strategy',
  measure_broker_spreads: 'Measure broker spreads',
  audit_trade_journal: 'Audit closed trades or a backtest trade list',
  verify_public_record: 'Verify a public trading record',
  check_lookahead: 'Check signals for look-ahead',
  extract_telegram_signals: 'Extract signals from a Telegram export'
}
for (const tool of TOOLS) {
  tool.title = TITLES[tool.name]
  tool.annotations = { title: TITLES[tool.name], readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
}

async function loadDataset(args, requiredKinds) {
  if (args?.demo) {
    if (args.pricesPath || args.signalsPath || args.tradesPath || args.pricesText || args.signalsText || args.tradesText) {
      throw Error('Supply either demo or local inputs, not both.')
    }
    return example(args.demo)
  }
  const files = {}
  if (args?.pricesPath && args?.pricesText) throw Error('Supply pricesPath or pricesText, not both.')
  if (args?.signalsPath && args?.signalsText) throw Error('Supply signalsPath or signalsText, not both.')
  if (args?.tradesPath && args?.tradesText) throw Error('Supply tradesPath or tradesText, not both.')
  if (args?.pricesPath) files.prices = await readLocalText(args.pricesPath)
  else if (args?.pricesText) files.prices = String(args.pricesText)
  if (args?.signalsPath) files.signals = await readLocalText(args.signalsPath)
  else if (args?.signalsText) files.signals = String(args.signalsText)
  if (args?.tradesPath) files.trades = await readLocalText(args.tradesPath, true)
  else if (args?.tradesText) files.trades = String(args.tradesText)
  if (files.trades) {
    const list = convertTradeList(files.trades, { symbol: args?.symbol, filename: args?.tradesPath, strategy: args?.strategy }, table)
    if (list) files.trades = list.csv
  }
  for (const kind of requiredKinds) {
    if (!files[kind]) throw Error(`Missing required input: ${kind} (or pass demo: "XAUUSD").`)
  }
  return loadFiles(files, {
    symbol: args?.symbol,
    offset: asFiniteNumber(args?.offset, 'offset') ?? 0,
    interval: (asFiniteNumber(args?.interval, 'interval') ?? 0) * 1000
  })
}

export async function callMcpTool(name, args = {}) {
  if (name === 'audit_signals') {
    const data = await loadDataset(args, ['prices', 'signals'])
    const costs = extractCosts(args)
    const doc = await report('signals', data, { costs, rule: 'import', trials: asFiniteNumber(args.trials, 'trials') })
    const s = doc.results.summary
    const costSharePct = s.gross > 0 ? Number(((s.cost / s.gross) * 100).toFixed(2)) : null
    const gateReasons = []
    const netLte = asFiniteNumber(args.failIfNetLte, 'failIfNetLte')
    const expLte = asFiniteNumber(args.failIfExpectancyLte, 'failIfExpectancyLte')
    if (netLte !== undefined && s.net <= netLte) gateReasons.push(`net ${s.net} <= ${netLte}`)
    const expectancy = s.expectancy ?? s.avg
    if (expLte !== undefined && !Number.isFinite(expectancy)) gateReasons.push('expectancy unavailable for this dataset')
    else if (expLte !== undefined && expectancy <= expLte) gateReasons.push(`expectancy ${expectancy} <= ${expLte}`)
    if (args.requireEdge !== undefined && typeof args.requireEdge !== 'boolean') throw Error('requireEdge must be true or false.')
    if (args.requireEdge && doc.evidence.status !== 'proven') gateReasons.push(edgeSentence(doc.evidence))
    if (args.requireBeatRandom !== undefined && typeof args.requireBeatRandom !== 'boolean') throw Error('requireBeatRandom must be true or false.')
    const compared = beatRandom('signals', data, { costs, rule: 'import' })
    if (args.requireBeatRandom && compared?.status !== 'beats') gateReasons.push(compared ? randomSentence(compared) : 'random entries unavailable')
    const minSharpe = asFiniteNumber(args.minSharpe, 'minSharpe')
    const sharpe = unseenSharpe('signals', data, { costs, rule: 'import', trials: asFiniteNumber(args.trials, 'trials') }, minSharpe ?? 1.5)
    if (minSharpe !== undefined && sharpe?.status !== 'pass') gateReasons.push(sharpe ? sharpeSentence(sharpe) : 'Sharpe gate unavailable')
    return {
      ...doc,
      ...(compared ? { beatRandom: { ...compared, sentence: randomSentence(compared) } } : {}),
      ...(sharpe ? { sharpeGate: { ...sharpe, sentence: sharpeSentence(sharpe) } } : {}),
      costSharePct,
      gatePassed: gateReasons.length === 0,
      gateReasons
    }
  }
  if (name === 'stress_test_strategy') {
    const data = await loadDataset(args, ['prices'])
    const costs = extractCosts(args)
    const controls = {
      costs,
      rule: args.rule ?? (data.signals.length ? 'import' : 'breakout'),
      length: asFiniteNumber(args.length, 'length'),
      stopBps: asFiniteNumber(args.stopBps, 'stopBps'),
      reward: asFiniteNumber(args.reward, 'reward'),
      fraction: asFiniteNumber(args.fraction, 'fraction'),
      riskPct: asFiniteNumber(args.riskPct, 'riskPct'),
      trials: asFiniteNumber(args.trials, 'trials')
    }
    const doc = await report('lab', data, controls)
    const compared = beatRandom('lab', data, controls)
    const sharpe = unseenSharpe('lab', data, controls)
    return {
      ...doc,
      ...(compared ? { beatRandom: { ...compared, sentence: randomSentence(compared) } } : {}),
      ...(sharpe ? { sharpeGate: { ...sharpe, sentence: sharpeSentence(sharpe) } } : {})
    }
  }
  if (name === 'measure_broker_spreads') {
    if (args.ticksPath && args.ticksText) throw Error('Supply ticksPath or ticksText, not both.')
    const raw = args.ticksPath ? await readLocalText(args.ticksPath) : args.ticksText
    if (!raw) throw Error('Supply ticksPath or ticksText with paired bid/ask quotes.')
    const offset = asFiniteNumber(args.offset, 'offset') ?? 0
    const units = asFiniteNumber(args.units, 'units') ?? 1
    const market = readMarket(String(raw), { symbol: args.symbol, offset })
    if (args.symbol && market.symbol !== args.symbol.trim().toUpperCase()) {
      throw Error('Entered symbol differs from the tick file.')
    }
    const stats = spreadStats(market, units)
    const result = {
      symbol: market.symbol,
      fromDate: new Date(market.bars[0].t).toISOString().slice(0, 10),
      toDate: new Date(market.bars.at(-1).t).toISOString().slice(0, 10),
      units,
      ...stats
    }
    if (args.emitReceipt) {
      result.receipt = await buildSpreadReceipt(market, {
        broker: args.broker,
        accountType: args.accountType || 'standard',
        symbol: args.symbol || market.symbol
      })
    }
    return result
  }
  if (name === 'audit_trade_journal') {
    const data = await loadDataset(args, ['trades'])
    const doc = await report('journal', data, {})
    const randomTrades = data.market ? randomHolds(data.trades, data.market) : null
    const analysis = analyze('journal', data, {})
    const review = tradeReview(analysis.rows)
    const summary = tradeSummary(data.trades, { minSharpe: asFiniteNumber(args.minSharpe, 'minSharpe') ?? 1.5, trials: asFiniteNumber(args.trials, 'trials') ?? 1 })
    return {
      ...doc,
      tradeSummary: randomTrades ? { ...summary, randomTrades } : summary,
      randomSentence: randomTrades ? holdsSentence(randomTrades) : null,
      sharpeSentence: summary.sharpeGate ? tradeSharpeSentence(summary.sharpeGate) : null,
      timingSummary: review.timing.map(({ label, count, net }) => ({ label, count, net })),
      costsSummary: review.costs.map(({ label, value }) => ({ label, value }))
    }
  }
  if (name === 'verify_public_record') {
    const kind = args?.kind
    const payload = args.filePath ? JSON.parse((await readLocalText(args.filePath)).replace(/^\uFEFF/, '')) : args.record
    if (kind === 'spread_receipt') return verifySpreadReceipt(payload)
    if (kind === 'spread_index') return aggregateSpreadIndex(payload)
    if (kind === 'tradeclaw') return checkCosts(payload, { pair: args.pair || '', month: args.month || '' })
    if (kind === 'clasig') return checkArchive(payload, args.pages || [])
    if (kind === 'report') {
      const view = args.view || payload?.view || 'signals'
      const data = example(args.demo || 'XAUUSD')
      const current = await report(view, data, payload?.config || {})
      // The audit tools add plain-language and gate fields beside the report. They are not part of
      // the digest, so a report an agent got from this server verifies as it came.
      const { costSharePct, gatePassed, gateReasons, randomSentence, sharpeSentence, timingSummary, costsSummary, ...saved } = payload ?? {}
      return checkReport(JSON.stringify(saved), current)
    }
    throw Error(`Unsupported verification kind: ${kind}`)
  }
  if (name === 'check_lookahead') {
    const full = args.fullPath ? await readLocalText(args.fullPath) : args.fullText
    const cut = args.cutPath ? await readLocalText(args.cutPath) : args.cutText
    if (typeof full !== 'string' || typeof cut !== 'string') throw Error('Supply both signal sets: fullPath or fullText, and cutPath or cutText.')
    return peekCheck(full, cut, {
      cutAt: args.cutAt,
      graceMinutes: asFiniteNumber(args.graceMinutes, 'graceMinutes') ?? 0,
      offset: asFiniteNumber(args.offset, 'offset') ?? 0
    })
  }
  if (name === 'extract_telegram_signals') {
    const text = args.filePath ? await readLocalText(args.filePath) : args.text
    if (typeof text !== 'string' || !text.trim()) throw Error('Supply filePath or text with a Telegram Desktop export.')
    const { rows, considered, skipped } = extractTelegram(text, { symbol: args.symbol, target: args.target ?? 'first', zone: args.zone ?? 'skip' })
    return {
      extracted: rows.length,
      considered,
      skipped: Object.fromEntries(Object.entries(skipped).filter(([, n]) => n).map(([k, n]) => [SKIP_REASONS[k], n])),
      rows,
      signalsCsv: extractedCsv(rows)
    }
  }
  throw Error(`Unknown tool: ${name}`)
}

const isLoopback = host => ['127.0.0.1', '::1', 'localhost'].includes(String(host).replace(/^\[|\]$/g, ''))

const validId = id => id === undefined || id === null || typeof id === 'string' || (typeof id === 'number' && Number.isFinite(id))

export async function handleMcpMessage(msg, { allowPaths = true } = {}) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string' || !validId(msg.id)) {
    return { jsonrpc: '2.0', id: msg && validId(msg.id) ? msg.id ?? null : null, error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request.' } }
  }
  const hasId = Object.hasOwn(msg, 'id') && msg.id !== undefined
  const reply = result => (hasId ? { jsonrpc: '2.0', id: msg.id, result } : null)
  const fail = (code, message) => (hasId ? { jsonrpc: '2.0', id: msg.id, error: { code, message } } : null)

  try {
    if (msg.method === 'initialize') {
      const requested = msg.params?.protocolVersion
      const protocolVersion = SUPPORTED_PROTOCOLS.includes(requested) ? requested : SUPPORTED_PROTOCOLS[0]
      return reply({
        protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: 'tradingrail', version: pkg.version },
        instructions: [
          'TradingRail checks whether a trading strategy or signal feed really works. Every tool reads local files or inline text, makes no network calls, places no orders and changes nothing.',
          'Pick the tool by what the user has:',
          '- A backtest\'s trade list (TradingView "List of trades" CSV, freqtrade result, backtesting.py or vectorbt trades, MT5/MT4 report): audit_trade_journal. Add pricesText or pricesPath to compare with random trades.',
          '- Signals (entry, stop, target) and candles: audit_signals for the result after spread, slippage and fees, a luck test, random entries and an unseen-data Sharpe gate.',
          '- A strategy rule or signals to stress: stress_test_strategy.',
          '- Two signal files from full and shortened prices: check_lookahead.',
          '- A Telegram channel export: extract_telegram_signals, show the rows, then audit_signals.',
          '- Bid/ask ticks: measure_broker_spreads. A saved report or receipt: verify_public_record.',
          'Pass file paths only when this server runs on the same computer as the files; otherwise pass the contents as the *Text argument. Call with demo: "XAUUSD" to see a working example first.',
          `Report a positive result as passing a check, not as proof of future profit. Spread receipts use ${SPREAD_SCHEMA}.`
        ].join('\n')
      })
    }
    if (msg.method === 'notifications/initialized' || msg.method.startsWith('notifications/')) {
      return null
    }
    if (msg.method === 'ping') return reply({})
    if (msg.method === 'tools/list') return reply({ tools: TOOLS })
    if (msg.method === 'tools/call') {
      const name = msg.params?.name
      const tool = TOOLS.find(t => t.name === name)
      if (typeof name !== 'string' || !tool) {
        return fail(-32602, `Unknown tool: ${name}. Tools: ${TOOLS.map(t => t.name).join(', ')}.`)
      }
      const args = msg.params?.arguments ?? {}
      const problems = argumentProblems(tool.inputSchema, args)
      if (!allowPaths && problems.length === 0 && args && typeof args === 'object') {
        for (const key of Object.keys(args)) {
          if (!/Path$/.test(key)) continue
          const text = key === 'filePath' ? (tool.inputSchema.properties.text ? 'text' : 'record') : key.replace(/Path$/, 'Text')
          problems.push(`This server runs away from your files and can't read "${key}". Pass the file's contents as "${text}" instead.`)
        }
      }
      if (problems.length) {
        return reply({ content: [{ type: 'text', text: `${name}: ${problems.join(' ')} ${tool.inputSchema.properties.demo ? ' Try demo: "XAUUSD" first to see a working call.' : ''}` }], isError: true })
      }
      try {
        const output = await callMcpTool(name, args)
        return reply({
          content: [{ type: 'text', text: JSON.stringify(output, null, 2) }],
          structuredContent: output,
          isError: false
        })
      } catch (err) {
        return reply({
          content: [{ type: 'text', text: `${name}: ${explainError(err, args)}` }],
          isError: true
        })
      }
    }
    return fail(-32601, `Method not found: ${msg.method}`)
  } catch (err) {
    return fail(-32603, err.message || String(err))
  }
}

export function startMcpServer(input = process.stdin, output = process.stdout) {
  const rl = createInterface({ input, crlfDelay: Infinity })
  let chain = Promise.resolve()
  rl.on('line', line => {
    const trimmed = line.trim()
    if (!trimmed) return
    chain = chain.then(async () => {
      let msg
      try {
        msg = JSON.parse(trimmed)
      } catch {
        output.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error.' } }) + '\n')
        return
      }
      const res = await handleMcpMessage(msg)
      if (!res) return
      let line
      try { line = JSON.stringify(res) }
      catch { line = JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32603, message: 'The answer could not be written as JSON.' } }) }
      output.write(line + '\n')
    })
  })
  return rl
}

/**
 * The same server over Streamable HTTP (POST JSON-RPC to /mcp, JSON answers), for clients that
 * connect to a URL. On a loopback address it may read local paths, as stdio does. On any other
 * address it refuses every *Path argument, so a hosted copy can't be used to read its own disk.
 */
export const MAX_BATCH = 16

export function startMcpHttpServer({ port = 8787, host = '127.0.0.1', allowPaths = isLoopback(host), origins = [], log = console.error } = {}) {
  const limit = FILE_LIMIT * 2 + 65536
  const server = createServer(async (req, res) => {
    const send = (status, body, headers = {}) => {
      if (res.headersSent) return res.destroy()
      let text = ''
      try { text = body === undefined ? '' : JSON.stringify(body) }
      catch { status = 500; text = JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32603, message: 'The answer could not be written as JSON.' } }) }
      res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers })
      res.end(text)
    }
    try {
      const url = new URL(req.url ?? '/', 'http://localhost')
      if (url.pathname !== '/mcp') return send(404, { error: 'The MCP endpoint is /mcp.' })
      // A web page may only call this server from its own machine, or from an origin given with --origin.
      const origin = req.headers.origin
      if (origin) {
        let ok = origins.includes(origin)
        if (!ok && isLoopback(host)) { try { ok = isLoopback(new URL(origin).hostname) } catch {} }
        if (!ok) return send(403, { error: 'Requests from web pages on other sites are refused.' })
      }
      if (req.method !== 'POST') return send(405, { error: 'POST JSON-RPC messages to /mcp.' }, { allow: 'POST' })
      if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) return send(415, { error: 'Send Content-Type: application/json.' })
      const version = req.headers['mcp-protocol-version']
      if (version && !SUPPORTED_PROTOCOLS.includes(version)) return send(400, { error: `Unsupported MCP-Protocol-Version ${version}. Supported: ${SUPPORTED_PROTOCOLS.join(', ')}.` })
      if (Number(req.headers['content-length']) > limit) return send(413, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Request too large. Send files up to 24 MiB.' } })
      const chunks = []
      let size = 0
      for await (const chunk of req) {
        size += chunk.length
        if (size > limit) return send(413, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Request too large. Send files up to 24 MiB.' } })
        chunks.push(chunk)
      }
      let body
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')) }
      catch { return send(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error.' } }) }
      const batch = Array.isArray(body)
      if (batch && (!body.length || body.length > MAX_BATCH)) {
        return send(400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: body.length ? `Send at most ${MAX_BATCH} messages in one batch.` : 'Empty batch.' } })
      }
      const answers = []
      for (const msg of batch ? body : [body]) {
        // A client's reply to us (a response, not a request) needs no answer.
        if (msg && typeof msg === 'object' && !Array.isArray(msg) && msg.jsonrpc === '2.0' && msg.method === undefined && ('result' in msg || 'error' in msg)) continue
        const answer = await handleMcpMessage(msg, { allowPaths })
        if (answer) answers.push(answer)
      }
      if (!answers.length) return send(202)
      send(200, batch ? answers : answers[0])
    } catch (err) {
      send(500, { jsonrpc: '2.0', id: null, error: { code: -32603, message: err.message || String(err) } })
    }
  })
  server.requestTimeout = 60000
  server.headersTimeout = 15000
  server.maxConnections = 64
  server.listen(port, host, () => {
    const { port: bound } = server.address()
    log(`TradingRail MCP server on http://${host.includes(':') ? `[${host}]` : host}:${bound}/mcp${allowPaths ? '' : ' (file paths refused; pass contents as text)'}`)
  })
  return server
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startMcpServer()
}
