import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { formatIndexMarkdown, auditHeadline } from '../lib/cli-format.js'
import { callMcpTool, handleMcpMessage } from '../mcp.js'

const runCli = (...args) => spawnSync(process.execPath, ['bin/tradingrail.js', ...args], { encoding: 'utf8' })

test('expectancy gate reads net R per signal instead of failing on a missing field', () => {
  const pass = runCli('audit', '--demo', 'XAUUSD', '--quiet', '--fail-if-expectancy-lte', '0')
  assert.equal(pass.status, 0, pass.stderr)
  const fail = runCli('audit', '--demo', 'XAUUSD', '--quiet', '--fail-if-expectancy-lte', '1')
  assert.equal(fail.status, 3)
  assert.match(fail.stderr, /Expectancy 0\.35\d+ <= threshold 1/)
})

test('MCP expectancy gate no longer passes silently', async () => {
  const pass = await callMcpTool('audit_signals', { demo: 'XAUUSD', failIfExpectancyLte: 0 })
  assert.equal(pass.gatePassed, true)
  const fail = await callMcpTool('audit_signals', { demo: 'XAUUSD', failIfExpectancyLte: 1 })
  assert.equal(fail.gatePassed, false)
  assert.match(fail.gateReasons[0], /^expectancy 0\.35/)
})

test('text and markdown formats show the after-cost headline and verdict', () => {
  const text = runCli('audit', '--demo', 'XAUUSD', '--format', 'text')
  assert.equal(text.status, 0)
  assert.match(text.stdout, /Verdict\s+UNPROVEN/)
  assert.match(text.stdout, /Net after costs\s+\+44\.75 R/)
  const md = runCli('audit', '--demo', 'BTCUSDT', '--format', 'markdown', '--fail-if-net-lte', '45')
  assert.equal(md.status, 3)
  assert.match(md.stdout, /TradingRail check: FAIL/)
  assert.match(md.stdout, /\| \*\*Net after costs\*\* \| \*\*\+40\.69 R\*\* \|/)
  assert.equal(runCli('audit', '--demo', 'XAUUSD', '--format', 'yaml').status, 1)
})

test('--summary appends markdown while stdout stays JSON', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tr-'))
  const file = join(dir, 'summary.md')
  const res = runCli('audit', '--demo', 'XAUUSD', '--summary', file)
  assert.equal(res.status, 0)
  assert.equal(JSON.parse(res.stdout).view, 'signals')
  assert.match(readFileSync(file, 'utf8'), /TradingRail check: UNPROVEN/)
})

test('headline marks a journal net and an empty spread index invites the first receipt', () => {
  assert.equal(auditHeadline({ view: 'journal', results: { net: -3 } }).net, -3)
  assert.match(formatIndexMarkdown({ markets: {} }), /No receipts yet/)
})

test('initialize accepts current MCP protocol revisions', async () => {
  for (const v of ['2025-11-25', '2025-06-18']) {
    const res = await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: v } })
    assert.equal(res.result.protocolVersion, v)
  }
})

test('index merge --format markdown ranks brokers by median spread', async () => {
  const { buildSpreadReceipt } = await import('../lib/spread-index.js')
  const { writeFileSync } = await import('node:fs')
  const ticks = spreads => ({ symbol: 'XAUUSD', step: 0, bars: spreads.map((s, i) => ({ t: Date.UTC(2026, 11, 18, 8 + Math.floor(i / 10), i % 10), bid: 2500 - s / 2, ask: 2500 + s / 2 })) })
  const dir = mkdtempSync(join(tmpdir(), 'tr-index-'))
  const wide = await buildSpreadReceipt(ticks([0.5, 0.6, 0.7, 0.8]), { broker: 'Wide FX', accountType: 'standard' })
  const tight = await buildSpreadReceipt(ticks([0.1, 0.2, 0.2, 0.3]), { broker: 'Tight FX', accountType: 'raw' })
  writeFileSync(join(dir, 'a.json'), JSON.stringify(wide))
  writeFileSync(join(dir, 'b.json'), JSON.stringify(tight))
  const res = runCli('index', 'merge', join(dir, 'a.json'), join(dir, 'b.json'), '--format', 'markdown')
  assert.equal(res.status, 0, res.stderr)
  const rows = res.stdout.split('\n').filter(l => /^\| \d/.test(l))
  assert.match(rows[0], /^\| 1 \| Tight FX \| raw \|/)
  assert.match(rows[1], /^\| 2 \| Wide FX \| standard \|/)
})

test('MCP registry metadata stays in step with package.json', async () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
  const server = JSON.parse(readFileSync('server.json', 'utf8'))
  assert.equal(server.name, pkg.mcpName)
  assert.equal(server.version, pkg.version)
  assert.equal(server.packages[0].identifier, pkg.name)
  assert.equal(server.packages[0].version, pkg.version)
  assert.ok(server.description.length <= 100)
})

test('init scaffolds a working cost gate and refuses to overwrite', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tr-init-'))
  const first = runCli('init', '--dir', dir)
  assert.equal(first.status, 0, first.stderr)
  const workflow = readFileSync(join(dir, '.github/workflows/tradingrail.yml'), 'utf8')
  assert.match(workflow, /uses: naimkatiman\/tradingrail@main/)
  assert.match(workflow, /prices: tradingrail\/prices\.csv/)
  const audit = runCli('audit', '--prices', join(dir, 'tradingrail/prices.csv'), '--signals', join(dir, 'tradingrail/signals.csv'), '--quiet', '--fail-if-net-lte', '0')
  assert.equal(audit.status, 0, audit.stderr)
  const again = runCli('init', '--dir', dir)
  assert.equal(again.status, 1)
  assert.match(again.stderr, /Already exists/)
  assert.equal(runCli('init', '--dir', dir, '--force').status, 0)
})

test('init --kind trades and --kind peek scaffold workflows whose sample files pass', () => {
  const trades = mkdtempSync(join(tmpdir(), 'tr-init-trades-'))
  assert.equal(runCli('init', '--kind', 'trades', '--dir', trades).status, 0)
  assert.match(readFileSync(join(trades, '.github/workflows/tradingrail.yml'), 'utf8'), /trades: tradingrail\/trades\.csv/)
  assert.equal(runCli('audit', '--trades', join(trades, 'tradingrail/trades.csv'), '--fail-if-net-lte', '0', '--quiet').status, 0)
  const peek = mkdtempSync(join(tmpdir(), 'tr-init-peek-'))
  assert.equal(runCli('init', '--kind', 'peek', '--dir', peek).status, 0)
  assert.match(readFileSync(join(peek, '.github/workflows/tradingrail.yml'), 'utf8'), /peek-command: node tradingrail\/strategy\.mjs/)
  const r = spawnSync(process.execPath, [join(process.cwd(), 'bin/tradingrail.js'), 'peek', '--run', `"${process.execPath}" tradingrail/strategy.mjs`, '--prices', 'tradingrail/prices.csv'], { cwd: peek, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(runCli('init', '--kind', 'nope', '--dir', peek).status, 1)
})

test('template prints synthetic sample files and rejects unknown kinds', () => {
  const ticks = spawnSync(process.execPath, ['bin/tradingrail.js', 'template', 'ticks', 'BTCUSDT'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  assert.equal(ticks.status, 0)
  assert.match(ticks.stdout, /^time,symbol,bid,ask\n.+,BTCUSDT,/)
  assert.equal(runCli('template', 'nope').status, 1)
})
