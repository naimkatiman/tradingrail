import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, copyFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { template } from '../lib/examples.js'
import { priceLines, cutPrices, cutIndices, cutsAtSignals, combinePeeks } from '../lib/peek-run.js'

const cli = fileURLToPath(new URL('../bin/tradingrail.js', import.meta.url))

const example = fileURLToPath(new URL('../examples/peek-strategy.mjs', import.meta.url))

async function setup() {
  const dir = await mkdtemp(join(tmpdir(), 'tr-peekrun-'))
  await writeFile(join(dir, 'prices.csv'), template('prices', 'XAUUSD'))
  await copyFile(example, join(dir, 'strategy.mjs'))
  return dir
}

const run = (dir, args) => spawnSync(process.execPath, [cli, 'peek', ...args], { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 26 })

test('a shortened price file keeps the header and lines up to the cut exactly', () => {
  const text = 'time,open,high,low,close\r\n' + Array.from({ length: 50 }, (_, i) =>
    `2026-01-01T${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}:00Z,1,2,0.5,1.5`).join('\r\n') + '\r\n'
  const p = priceLines(text, { symbol: 'EURUSD' })
  assert.equal(p.lines.length, 50)
  assert.equal(p.eol, '\r\n')
  const cut = cutPrices(p, 30)
  assert.equal(cut.split('\r\n').filter(Boolean).length, 32)
  assert.ok(text.startsWith(cut))
  assert.throws(() => cutPrices(p, 49), /both sides/)
  assert.deepEqual(cutIndices(2048, 2), [682, 1365])
  assert.throws(() => cutIndices(30, 2), /42 prices/)
  assert.equal(combinePeeks([{ peeks: 0, verdict: 'clean' }, { peeks: 2, verdict: 'peeks' }]).verdict, 'peeks')
  assert.equal(combinePeeks([{ peeks: 0, verdict: 'none' }]).verdict, 'none')
  const times = Array.from({ length: 100 }, (_, i) => i * 60000)
  assert.deepEqual(cutsAtSignals(times, [30, 45, 60, 75].map(i => i * 60000 + 5), 2), [45, 60])
  assert.deepEqual(cutsAtSignals(times, [5], 2), cutIndices(100, 2))
})

test('peek --run passes an honest strategy and catches one that reads the next close', async () => {
  const dir = await setup()
  const clean = run(dir, ['--run', `"${process.execPath}" strategy.mjs`, '--prices', 'prices.csv'])
  assert.equal(clean.status, 0, clean.stderr)
  assert.match(clean.stdout, /Clean: all \d+ signals before the cut are identical/)
  assert.match(clean.stderr, /Running your strategy on the full prices/)
  for (const cuts of ['1', '2', '3', '5']) {
    const peek = run(dir, ['--run', `"${process.execPath}" strategy.mjs peek`, '--prices', 'prices.csv', '--format', 'json', '--cuts', cuts])
    assert.equal(peek.status, 3, `cuts ${cuts}: ${peek.stderr}`)
    const doc = JSON.parse(peek.stdout)
    assert.equal(doc.verdict, 'peeks')
    assert.equal(doc.cuts, Number(cuts))
    assert.equal(doc.peeks, Number(cuts))
  }
  const byDefault = run(dir, ['--run', `"${process.execPath}" strategy.mjs peek`, '--prices', 'prices.csv'])
  assert.equal(byDefault.status, 3)
})

test('every run reads a copy in one encoding, also when the original is UTF-16', async () => {
  const dir = await setup()
  const text = template('prices', 'XAUUSD')
  await writeFile(join(dir, 'u16.csv'), Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]))
  const r = run(dir, ['--run', `"${process.execPath}" strategy.mjs`, '--prices', 'u16.csv'])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /Clean/)
})

test('peek --run explains a failing command, missing output and wrong options', async () => {
  const dir = await setup()
  const fails = run(dir, ['--run', `"${process.execPath}" -e "process.exit(4)"`, '--prices', 'prices.csv'])
  assert.equal(fails.status, 1)
  assert.match(fails.stderr, /exited with 4 on the full prices/)
  const silent = run(dir, ['--run', `"${process.execPath}" -e "0"`, '--prices', 'prices.csv'])
  assert.match(silent.stderr, /wrote no signals/)
  assert.match(run(dir, ['--run', 'x']).stderr, /--prices/)
  assert.match(run(dir, ['--run', 'x', '--prices', 'prices.csv', '--cut-at', '2026-01-05']).stderr, /Leave out/)
})
