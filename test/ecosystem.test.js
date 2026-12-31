import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync, spawn } from 'node:child_process'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as sdk from '../index.js'
import { handleMcpMessage, TOOLS } from '../mcp.js'

const runCli = (...args) => spawnSync(process.execPath, ['bin/tradingrail.js', ...args], { encoding: 'utf8' })

test('public ESM SDK exports core audit, spread index and record verification primitives', async () => {
  const data = sdk.example('XAUUSD')
  const doc = await sdk.report('signals', data, {})
  assert.equal(doc.method, sdk.method)
  assert.equal(doc.results.summary.n, 126)
  assert.equal(typeof sdk.buildSpreadReceipt, 'function')
  assert.equal(typeof sdk.aggregateSpreadIndex, 'function')
})

test('CLI audit supports CI execution-cost gates returning exit code 3 on failure', () => {
  const pass = runCli('audit', '--demo', 'XAUUSD', '--fail-if-net-lte', '40')
  assert.equal(pass.status, 0, pass.stderr)
  assert.equal(JSON.parse(pass.stdout).results.summary.n, 126)

  const failNet = runCli('audit', '--demo', 'XAUUSD', '--fail-if-net-lte', '50')
  assert.equal(failNet.status, 3)
  assert.match(failNet.stderr, /TradingRail check failed: Net result/)

  const failShare = runCli('audit', '--demo', 'XAUUSD', '--fail-if-cost-share-gte', '20', '--quiet')
  assert.equal(failShare.status, 3)
  assert.equal(failShare.stdout.trim(), '')
})

test('CLI spreads and index subcommands emit, verify and merge anonymized receipts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tradingrail-cli-'))
  try {
    const tickFileA = join(dir, 'broker-a.tsv')
    const tickFileB = join(dir, 'broker-b.tsv')
    const receiptA = join(dir, 'receipt-a.json')
    const receiptB = join(dir, 'receipt-b.json')
    await writeFile(tickFileA, '<DATE>\t<TIME>\t<BID>\t<ASK>\n2026.12.18\t08:00:00.000\t2499.90\t2500.10\n2026.12.18\t08:01:00.000\t2499.90\t2500.10\n2026.12.18\t09:00:00.000\t2499.85\t2500.15\n')
    await writeFile(tickFileB, '<DATE>\t<TIME>\t<BID>\t<ASK>\n2026.12.18\t08:00:00.000\t2499.60\t2500.40\n2026.12.18\t08:01:00.000\t2499.50\t2500.50\n')

    const genA = runCli('spreads', '--ticks', tickFileA, '--symbol', 'XAUUSD', '--broker', 'Broker A', '--account', 'raw', '--receipt')
    assert.equal(genA.status, 0, genA.stderr)
    const genB = runCli('spreads', '--ticks', tickFileB, '--symbol', 'XAUUSD', '--broker', 'Broker B', '--account', 'standard', '--receipt')
    assert.equal(genB.status, 0, genB.stderr)
    await writeFile(receiptA, genA.stdout)
    await writeFile(receiptB, genB.stdout)

    const verify = runCli('index', 'verify', receiptA, receiptB)
    assert.equal(verify.status, 0, verify.stderr)
    assert.equal(JSON.parse(verify.stdout).count, 2)

    const merged = runCli('index', 'merge', receiptB, receiptA)
    assert.equal(merged.status, 0, merged.stderr)
    const idx = JSON.parse(merged.stdout)
    assert.equal(idx.markets.XAUUSD[0].broker, 'Broker A')
    assert.equal(idx.markets.XAUUSD[1].broker, 'Broker B')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('MCP handler serves initialize, tools/list and all local research tools cleanly', async () => {
  const init = await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } })
  assert.equal(init.result.serverInfo.name, 'tradingrail')
  assert.equal(init.result.protocolVersion, '2025-03-26')

  const notif = await handleMcpMessage({ jsonrpc: '2.0', method: 'notifications/initialized' })
  assert.equal(notif, null)

  const list = await handleMcpMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
  assert.equal(list.result.tools.length, TOOLS.length)
  for (const t of list.result.tools) {
    assert.equal(typeof t.title, 'string', t.name)
    assert.deepEqual(t.annotations, { title: t.title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false })
  }
  assert.deepEqual(list.result.tools.map(t => t.name), ['check_backtest', 'check_signals', 'check_sharpe', 'check_lookahead', 'measure_broker_spreads'])
  const every = await handleMcpMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, { all: true })
  assert.equal(every.result.tools.length, 8)
  for (const t of every.result.tools) assert.equal(t.annotations.readOnlyHint, true, t.name)
  // Old names still answer, with the full report.

  const audit = await handleMcpMessage({
    jsonrpc: '2.0', id: 3, method: 'tools/call',
    params: { name: 'audit_signals', arguments: { demo: 'XAUUSD', spread: 5, failIfNetLte: 40 } }
  })
  assert.equal(audit.result.isError, false)
  assert.equal(audit.result.structuredContent.gatePassed, false)
  assert.ok(audit.result.structuredContent.costSharePct > 20)

  const spreads = await handleMcpMessage({
    jsonrpc: '2.0', id: 4, method: 'tools/call',
    params: {
      name: 'measure_broker_spreads',
      arguments: {
        ticksText: '<DATE>\t<TIME>\t<BID>\t<ASK>\n2026.12.18\t10:00:00.000\t1.1000\t1.1001\n2026.12.18\t10:01:00.000\t1.1000\t1.1002\n',
        symbol: 'EURUSD',
        units: 100000,
        emitReceipt: true,
        broker: 'MCP Test Broker',
        accountType: 'ecn'
      }
    }
  })
  assert.equal(spreads.result.isError, false)
  const receipt = spreads.result.structuredContent.receipt
  assert.equal(receipt.schema, 'tradingrail-spread/0.1')

  const verified = await handleMcpMessage({
    jsonrpc: '2.0', id: 5, method: 'tools/call',
    params: { name: 'verify_public_record', arguments: { kind: 'spread_receipt', record: receipt } }
  })
  assert.equal(verified.result.isError, false)
  assert.equal(verified.result.structuredContent.ok, true)

  const journal = await handleMcpMessage({
    jsonrpc: '2.0', id: 6, method: 'tools/call',
    params: { name: 'audit_trade_journal', arguments: { demo: 'XAUUSD' } }
  })
  assert.equal(journal.result.isError, false)
  assert.equal(journal.result.structuredContent.results.positions, 128)

  const stress = await handleMcpMessage({
    jsonrpc: '2.0', id: 7, method: 'tools/call',
    params: { name: 'stress_test_strategy', arguments: { demo: 'XAUUSD', rule: 'breakout', fraction: 0.3 } }
  })
  assert.equal(stress.result.isError, false)
  assert.equal(stress.result.structuredContent.view, 'lab')
  assert.ok(stress.result.structuredContent.results.split)

  const unknown = await handleMcpMessage({
    jsonrpc: '2.0', id: 8, method: 'tools/call',
    params: { name: 'nonexistent', arguments: {} }
  })
  assert.equal(unknown.error.code, -32602)
})

test('MCP stdio server responds over piped stdin/stdout via tradingrail mcp', async () => {
  const child = spawn(process.execPath, ['bin/tradingrail.js', 'mcp'], { stdio: ['pipe', 'pipe', 'pipe'] })
  const lines = []
  let errText = ''
  child.stderr.on('data', chunk => { errText += chunk.toString() })
  const output = new Promise((resolve, reject) => {
    let buf = ''
    child.stdout.on('data', chunk => {
      buf += chunk.toString()
      const parts = buf.split('\n')
      buf = parts.pop()
      for (const p of parts) if (p.trim()) lines.push(JSON.parse(p))
      if (lines.length >= 2) resolve()
    })
    child.on('error', reject)
    child.on('exit', code => { if (lines.length < 2) reject(Error(`MCP exited early (${code}): ${errText}`)) })
  })
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 10, method: 'initialize', params: { protocolVersion: '2025-03-26' } }) + '\n')
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 11, method: 'ping' }) + '\n')
  child.stdin.end()
  await output
  assert.equal(lines[0].id, 10)
  assert.equal(lines[0].result.serverInfo.name, 'tradingrail')
  assert.equal(lines[1].id, 11)
  assert.deepEqual(lines[1].result, {})
})
