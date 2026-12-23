// How often does each rule approve a strategy that has NO edge? Run: node scripts/calibrate-edge.js
// Every "no edge" strategy below averages zero or less after costs, so every approval is a mistake.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { availableParallelism } from 'node:os'
import { edgeTest, asBets, ALPHA } from '../lib/edge.js'
import { verifySignals, strategySignals } from '../lib/proof.js'

let state = 0
const rnd = () => { // mulberry32
  state = (state + 0x6D2B79F5) | 0
  let t = Math.imul(state ^ (state >>> 15), 1 | state)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const two = (p, win, loss) => () => rnd() < p ? win : -loss
const solo = draw => n => Array.from({ length: n }, (_, i) => ({ net: draw(), from: 2 * i, to: 2 * i + 1 }))
// Five signals open together, 80% of the time all following the same coin flip.
const crowd = n => Array.from({ length: n }, (_, i) => i).reduce((rows, i) => {
  if (i % 5 === 0) crowd.shared = rnd() < 0.5 ? 1 : -1
  rows.push({ net: rnd() < 0.8 ? crowd.shared : rnd() < 0.5 ? 1 : -1, from: 10 * Math.floor(i / 5) + i % 5, to: 10 * Math.floor(i / 5) + 9 })
  return rows
}, [])
// Winners close at once and losers stay open across the next six signals. Averaging signals that
// overlap hides those losses, so a test that does it approves this one about half the time.
const slowLosers = n => Array.from({ length: n }, (_, i) => rnd() < 0.8 ? { net: 0.25, from: 2 * i, to: 2 * i + 1 } : { net: -1, from: 2 * i, to: 2 * i + 13 })

// The rest replay signals on a fair random price with no costs, so nothing can have an edge.
const START = Date.UTC(2026, 0, 5), MINUTE = 60000, free = { spread: 0, slip: 0, fee: 0, minutes: 240 }
function randomPrices(count, minutes) {
  let p = 100000
  const bars = []
  for (let i = 0; i < count; i++) {
    const o = p
    let h = p, l = p
    for (let j = 0; j < minutes; j++) { p += rnd() < 0.5 ? 10 : -10; h = Math.max(h, p); l = Math.min(l, p) }
    bars.push({ t: START + i * minutes * MINUTE, o, h, l, c: p })
  }
  return { symbol: 'X', step: minutes * MINUTE, bars }
}
const buy = (bar, id, entry, stop, target) => ({ id, symbol: 'X', t: bar.t, entry, dir: 1, kind: 'market', stop, target, until: null })
function tightTarget(n) { // a buy every 30 minutes, target 0.25R away, often still open at the next one
  const market = randomPrices(n * 30 + 300, 1)
  return verifySignals(Array.from({ length: n }, (_, k) => {
    const bar = market.bars[k * 30 + 10]
    return buy(bar, k, bar.o, bar.o - 160, bar.o + 40)
  }), market, free)
}
function lateEntries(n) { // the price already ran 5R from the quoted entry, and the market often closes before the result
  const market = randomPrices(n * 72, 5)
  const signals = Array.from({ length: n }, (_, k) => {
    const bar = market.bars[k * 72 + 24]
    return buy(bar, k, bar.o - 300, bar.o - 360, bar.o + 60)
  })
  market.bars = market.bars.filter((_, i) => i % 72 < 60)
  return verifySignals(signals, market, free)
}
function editedLosers(n) { // a coin flip, but every losing post is edited afterwards
  const market = randomPrices(n * 24, 5)
  const signals = Array.from({ length: n }, (_, k) => {
    const bar = market.bars[k * 24 + 2]
    return buy(bar, k, bar.o, bar.o - 60, bar.o + 60)
  })
  const lost = new Set(verifySignals(signals, market, free).filter(r => r.net < 0).map(r => r.id))
  return verifySignals(signals.map(s => ({ ...s, edited: lost.has(s.id) })), market, free)
}
function crossRule(n) {
  const market = randomPrices(n * 7, 15)
  return verifySignals(strategySignals(market, { rule: 'cross', length: 12, stopBps: 15, reward: 1.5 }).slice(0, n), market, free)
}
const replayed = make => n => asBets(make(n))
const none = {
  'coin flip, 1R each way': solo(two(0.5, 1, 1)),
  'trend: 30% win, +2.33R': solo(two(0.3, 7 / 3, 1)),
  '95% win rate, rare -1R': solo(two(0.95, 1 / 19, 1)),
  '99% win rate, rare -2R': solo(two(0.99, 2 / 99, 2)),
  'five at once, same move': crowd,
  'losers stay open longer': slowLosers,
  'replay: tight target': replayed(tightTarget),
  'replay: late entries': replayed(lateEntries),
  'replay: edited losers': replayed(editedLosers),
  'replay: average cross': replayed(crossRule)
}
const everyLook = ['coin flip, 1R each way', 'losers stay open longer', 'replay: tight target', 'replay: late entries', 'replay: edited losers']
const edge = { '+0.10R': 0.1, '+0.20R': 0.2, '+0.30R': 0.3, '+0.50R': 0.5 }

const RUNS = Number(process.argv[2] ?? 4000), SLOW = Math.ceil(RUNS / 4), LOOKS = 200
const sizes = [30, 100, 300], edgeSizes = [100, 300, 1000]
const tstat = xs => { const m = xs.reduce((a, b) => a + b, 0) / xs.length, v = xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1); return v > 0 ? m / Math.sqrt(v / xs.length) : m > 0 ? Infinity : -Infinity }
const passesT = xs => xs.length > 9 && tstat(xs) > 1.645

const measure = {
  once({ name, n, runs }) {
    let net = 0, t = 0, e = 0
    for (let i = 0; i < runs; i++) {
      const rows = none[name](n), xs = rows.map(r => r.net).filter(Number.isFinite)
      net += xs.reduce((a, b) => a + b, 0) > 1e-9
      t += passesT(xs)
      e += edgeTest(rows).status === 'proven'
    }
    return [net / runs, t / runs, e / runs]
  },
  // The CI case: check after every signal, knowing only what had closed by then, and stop at the
  // first approval.
  every({ name, runs }) {
    let t = 0, e = 0
    for (let i = 0; i < runs; i++) {
      const rows = none[name](LOOKS)
      let tHit = false, eHit = false
      for (let k = 1; k <= LOOKS && !(tHit && eHit); k++) {
        const now = k < LOOKS ? rows[k].from : Infinity
        const seen = rows.slice(0, k).map(r => (r.to ?? Infinity) <= now ? r : { net: null, unknown: true, from: r.from, to: null })
        tHit ||= passesT(seen.map(r => r.net).filter(Number.isFinite))
        eHit ||= edgeTest(seen).status === 'proven'
      }
      t += tHit; e += eHit
    }
    return [null, t / runs, e / runs]
  },
  real({ name, n, runs }) {
    const draw = two(0.45, (edge[name] + 0.55) / 0.45, 1)
    let ok = 0
    for (let i = 0; i < runs; i++) ok += edgeTest(solo(draw)(n)).status === 'proven'
    return ok / runs
  }
}

if (isMainThread) {
  const runsOf = name => name.startsWith('replay') ? SLOW : RUNS
  const jobs = [
    ...Object.keys(none).flatMap(name => sizes.map(n => ({ kind: 'once', name, n, runs: runsOf(name) }))),
    ...everyLook.map(name => ({ kind: 'every', name, runs: Math.min(RUNS, 1000) })),
    ...Object.keys(edge).flatMap(name => edgeSizes.map(n => ({ kind: 'real', name, n, runs: Math.min(RUNS, 600) })))
  ]
  const results = Array(jobs.length), order = jobs.map((_, i) => i).sort((a, b) => weight(jobs[b]) - weight(jobs[a]))
  function weight(j) { return j.runs * (j.n ?? 20000) * (j.name.startsWith('replay') ? 20 : 1) }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(6, availableParallelism() >> 1)) }, () => new Promise((done, fail) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: jobs, argv: process.argv.slice(2) })
    const next = () => order.length ? worker.postMessage(order.shift()) : worker.terminate().then(done)
    worker.on('message', ([i, value]) => { results[i] = value; next() })
    worker.on('error', fail)
    next()
  })))

  const pct = x => x == null ? 'n/a'.padStart(7) : (100 * x).toFixed(1).padStart(6) + '%'
  let worst = 0
  console.log(`No-edge strategies wrongly approved (${RUNS} runs each, ${SLOW} for replays, target at most ${ALPHA * 100}%)\n`)
  console.log('Strategy'.padEnd(26) + 'signals   net > 0   t-test  edge test')
  jobs.forEach((j, i) => {
    if (j.kind === 'real') return
    worst = Math.max(worst, results[i][2])
    console.log(j.name.padEnd(26) + String(j.n ?? 'every').padStart(7) + '  ' + results[i].map(pct).join('  '))
  })
  console.log('\nReal edges correctly approved (win 45% of the time)\n')
  console.log('Edge per signal'.padEnd(18) + edgeSizes.map(n => `${n} signals`.padStart(14)).join(''))
  for (const name of Object.keys(edge)) {
    console.log(name.padEnd(18) + jobs.map((j, i) => j.kind === 'real' && j.name === name ? pct(results[i]).padStart(14) : '').join(''))
  }
  console.log(`\nWorst false approval rate: ${(worst * 100).toFixed(1)}%`)
  if (worst > ALPHA) { console.error('The edge test approves too many no-edge strategies.'); process.exitCode = 1 }
} else {
  // Each job has its own seed, so the numbers do not depend on how many workers share the list.
  parentPort.on('message', i => {
    state = 20261223 + i * 1000003
    parentPort.postMessage([i, measure[workerData[i].kind](workerData[i])])
  })
}
