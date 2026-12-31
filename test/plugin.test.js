import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const plugin = join(root, 'plugins', 'tradingrail')

test('the plugin copy of the engine matches the source', () => {
  const r = spawnSync(process.execPath, [join(root, 'scripts', 'build-plugin.js'), '--check'], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
})

test('plugin manifests agree with the package and the marketplace points at the folder', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const claude = JSON.parse(readFileSync(join(plugin, '.claude-plugin', 'plugin.json'), 'utf8'))
  const codex = JSON.parse(readFileSync(join(plugin, '.codex-plugin', 'plugin.json'), 'utf8'))
  const market = JSON.parse(readFileSync(join(root, '.claude-plugin', 'marketplace.json'), 'utf8'))
  assert.equal(claude.version, pkg.version)
  assert.equal(codex.version, pkg.version)
  assert.equal(market.plugins[0].name, claude.name)
  assert.ok(existsSync(join(root, market.plugins[0].source, '.claude-plugin', 'plugin.json')))
  // No hooks and no top-level bin/: ChatGPT refuses hooks and Claude chat refuses bin/.
  assert.ok(!existsSync(join(plugin, 'hooks')) && !existsSync(join(plugin, 'bin')))
  const skill = readFileSync(join(plugin, 'skills', 'check-backtest', 'SKILL.md'), 'utf8')
  assert.match(skill, /^---\nname: check-backtest\ndescription: .*Use when .*Not for /s)
  assert.equal(readdirSync(join(plugin, 'evals')).filter(n => !n.includes('.')).length, 12)
})

test('the plugin runs from an empty folder with nothing else installed', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tr-plugin-run-'))
  cpSync(plugin, join(dir, 'tradingrail'), { recursive: true })
  const work = join(dir, 'work')
  cpSync(join(root, 'test', 'fixtures', 'RSI_Strategy_BINANCE_BTCUSDT_2026-01-05_8f3a1.csv'), join(work, 'RSI_Strategy_BINANCE_BTCUSDT_2026-01-05_8f3a1.csv'))
  const cli = join(dir, 'tradingrail', 'skills', 'check-backtest', 'scripts', 'bin', 'tradingrail.js')
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd: work, encoding: 'utf8' })
  const trades = run('audit', '--trades', 'RSI_Strategy_BINANCE_BTCUSDT_2026-01-05_8f3a1.csv', '--format', 'text')
  assert.equal(trades.status, 0, trades.stderr)
  assert.match(trades.stdout, /Verdict\s+(PASS|UNPROVEN|LOSES)/)
  const demo = run('audit', '--demo', 'XAUUSD', '--format', 'text')
  assert.match(demo.stdout, /synthetic data/)
  assert.equal(run('init', '--kind', 'peek').status, 0)
  const peek = run('peek', '--run', `${process.execPath} tradingrail/strategy.mjs`, '--prices', 'tradingrail/prices.csv')
  assert.ok([0, 3].includes(peek.status), peek.stderr)
  const mcp = spawnSync(process.execPath, [cli, 'mcp'], { cwd: work, encoding: 'utf8', timeout: 10000,
    input: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) + '\n' })
  assert.match(mcp.stdout, /check_backtest/)
  assert.equal(run('--version').stdout.trim(), JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version)
})
