import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { callMcpTool } from '../mcp.js'

// Random buys in a gold-like market rising 60% a year, written as the files a user would pass.
function risingWorld(seed) {
  let s = seed
  const u = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
  const g = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u())
  const step = 36e5, dt = 1 / (252 * 24), vol = 0.18, mu = Math.log(1.6) - vol * vol / 2, t0 = Date.UTC(2026, 0, 1)
  const bars = []
  let x = Math.log(2000)
  for (let i = 0; i < 126 * 24; i++) {
    const o = Math.exp(x); let hi = o, lo = o
    for (let k = 0; k < 4; k++) { x += mu * dt / 4 + vol * Math.sqrt(dt / 4) * g(); hi = Math.max(hi, Math.exp(x)); lo = Math.min(lo, Math.exp(x)) }
    bars.push({ t: t0 + i * step, o, h: hi, l: lo, c: Math.exp(x) })
  }
  const iso = t => new Date(t).toISOString()
  const prices = ['time,symbol,open,high,low,close', ...bars.map(b => [iso(b.t), 'XAUUSD', b.o.toFixed(3), b.h.toFixed(3), b.l.toFixed(3), b.c.toFixed(3)].join(','))].join('\n') + '\n'
  const picks = Array.from({ length: 126 }, () => 24 + Math.floor(u() * (bars.length - 24 * 12))).sort((a, b) => a - b)
  const signals = ['id,time,symbol,side,entry,stop,target', ...picks.map((i, k) => {
    const e = bars[i].o
    return ['S' + k, iso(bars[i].t), 'XAUUSD', 'BUY', e.toFixed(3), (e * 0.98).toFixed(3), (e * 1.03).toFixed(3)].join(',')
  })].join('\n') + '\n'
  return { prices, signals }
}

const cli = (...args) => spawnSync(process.execPath, ['bin/tradingrail.js', 'audit', ...args], { encoding: 'utf8' })

test('--beat-random passes real timing on the gold demo and stops random buys in a rising market', () => {
  const demo = cli('--demo', 'XAUUSD', '--quiet', '--beat-random')
  assert.equal(demo.status, 0, demo.stderr)
  const dir = mkdtempSync(join(tmpdir(), 'tr-random-'))
  let stopped = 0, profitable = 0
  for (const seed of [3, 7, 11]) {
    const { prices, signals } = risingWorld(seed)
    const p = join(dir, `p${seed}.csv`), q = join(dir, `s${seed}.csv`)
    writeFileSync(p, prices); writeFileSync(q, signals)
    const res = cli('--prices', p, '--signals', q, '--minutes', '43200', '--beat-random')
    assert.ok(res.stdout, res.stderr)
    const doc = JSON.parse(res.stdout)
    if (doc.results.summary.net > 0) profitable++
    if (res.status === 3) { stopped++; assert.match(res.stderr, /Random entries in the same market made/) }
  }
  assert.ok(profitable >= 2, 'random buys should usually make money in a rising market')
  assert.ok(stopped >= 2, 'the gate should stop most of them')
})

test('text output carries the random-entries line and saved reports with it still verify', () => {
  const text = cli('--demo', 'XAUUSD', '--format', 'text')
  assert.match(text.stdout, /Random entries\s+Random entries in the same market made/)
  const dir = mkdtempSync(join(tmpdir(), 'tr-verify-'))
  const saved = join(dir, 'r.json')
  writeFileSync(saved, cli('--demo', 'XAUUSD', '--beat-random').stdout)
  const check = cli('--demo', 'XAUUSD', '--verify', saved)
  assert.equal(check.status, 0, check.stdout + check.stderr)
})

test('MCP audit_signals reports beatRandom and honours requireBeatRandom', async () => {
  const out = await callMcpTool('audit_signals', { demo: 'XAUUSD', requireBeatRandom: true })
  assert.equal(out.beatRandom.status, 'beats')
  assert.match(out.beatRandom.sentence, /random sets did as well/)
  assert.equal(out.gatePassed, true)
  const lab = await callMcpTool('stress_test_strategy', { demo: 'XAUUSD' })
  assert.ok(['beats', 'matches', 'losing', 'none'].includes(lab.beatRandom.status))
})

test('--min-sharpe fails closed on too little unseen data and reports the Sharpe gate', async () => {
  const short = cli('--demo', 'XAUUSD', '--quiet', '--min-sharpe', '1.5')
  assert.equal(short.status, 3)
  assert.match(short.stderr, /Too little unseen data to judge/)
  assert.equal(cli('--demo', 'XAUUSD', '--quiet', '--min-sharpe', '50').status, 1)
  const text = cli('--demo', 'XAUUSD', '--format', 'text')
  assert.match(text.stdout, /Sharpe gate\s+/)
  const out = await callMcpTool('audit_signals', { demo: 'XAUUSD', minSharpe: 1.5 })
  assert.equal(out.sharpeGate.status, 'too-few')
  assert.equal(out.gatePassed, false)
  const dir = mkdtempSync(join(tmpdir(), 'tr-sharpe-'))
  const saved = join(dir, 'r.json')
  writeFileSync(saved, cli('--demo', 'XAUUSD', '--format', 'json', '--min-sharpe', '0').stdout)
  assert.ok(JSON.parse(readFileSync(saved, 'utf8')).sharpeGate)
  assert.equal(cli('--demo', 'XAUUSD', '--verify', saved).status, 0)
})

test('--min-sharpe passes a long holdout with a real edge', () => {
  // Two years of hourly gold-like prices with a daily signal that sees four hours ahead.
  let s = 5
  const u = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
  const g = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u())
  const bars = [], t0 = Date.UTC(2025, 0, 1), dt = 1 / (252 * 24)
  let x = Math.log(2000)
  for (let i = 0; i < 730 * 24; i++) {
    const o = Math.exp(x); let hi = o, lo = o
    for (let k = 0; k < 4; k++) { x += 0.18 * Math.sqrt(dt / 4) * g(); hi = Math.max(hi, Math.exp(x)); lo = Math.min(lo, Math.exp(x)) }
    bars.push({ t: t0 + i * 36e5, o, h: hi, l: lo, c: Math.exp(x) })
  }
  const iso = t => new Date(t).toISOString()
  const rows = ['id,time,symbol,side,entry,stop,target']
  for (let d = 1; d < 728; d++) {
    const i = d * 24 + 10, e = bars[i].o, up = bars[i + 4].c > e, dir = up ? 1 : -1
    rows.push(['S' + d, iso(bars[i].t), 'XAUUSD', up ? 'BUY' : 'SELL', e.toFixed(3), (e * (1 - dir * 0.004)).toFixed(3), (e * (1 + dir * 0.004)).toFixed(3)].join(','))
  }
  const dir = mkdtempSync(join(tmpdir(), 'tr-edge-'))
  const p = join(dir, 'p.csv'), q = join(dir, 's.csv')
  writeFileSync(p, ['time,symbol,open,high,low,close', ...bars.map(b => [iso(b.t), 'XAUUSD', b.o.toFixed(3), b.h.toFixed(3), b.l.toFixed(3), b.c.toFixed(3)].join(','))].join('\n') + '\n')
  writeFileSync(q, rows.join('\n') + '\n')
  const res = cli('--prices', p, '--signals', q, '--minutes', '1440', '--quiet', '--min-sharpe', '1.5')
  assert.equal(res.status, 0, res.stderr)
})
