// How often does each rule approve a strategy that has NO edge? Run: node scripts/calibrate-edge.js
// Every "no edge" strategy below averages exactly zero after costs, so every approval is a mistake.
import { edgeTest, logEvidence, ALPHA } from '../lib/edge.js'

let state = 20261222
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
const none = {
  'coin flip, 1R each way': solo(two(0.5, 1, 1)),
  'trend: 30% win, +2.33R': solo(two(0.3, 7 / 3, 1)),
  '95% win rate, rare -1R': solo(two(0.95, 1 / 19, 1)),
  '99% win rate, rare -2R': solo(two(0.99, 2 / 99, 2)),
  'five at once, same move': crowd
}
const edge = { '+0.10R': 0.1, '+0.20R': 0.2, '+0.30R': 0.3, '+0.50R': 0.5 }
const sizes = [30, 100, 300], RUNS = Number(process.argv[2] ?? 4000)
const tstat = xs => { const m = xs.reduce((a, b) => a + b, 0) / xs.length, v = xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1); return v > 0 ? m / Math.sqrt(v / xs.length) : m > 0 ? Infinity : -Infinity }
const pct = x => (100 * x).toFixed(1).padStart(6) + '%'
let worst = 0
console.log(`No-edge strategies wrongly approved (${RUNS} runs each, target at most ${ALPHA * 100}%)\n`)
console.log('Strategy'.padEnd(26) + 'signals   net > 0   t-test  edge test')
for (const [name, make] of Object.entries(none)) for (const n of sizes) {
  let net = 0, t = 0, e = 0
  for (let i = 0; i < RUNS; i++) {
    const rows = make(n), xs = rows.map(r => r.net)
    net += xs.reduce((a, b) => a + b, 0) > 1e-9
    t += tstat(xs) > 1.645
    e += edgeTest(rows).status === 'proven'
  }
  worst = Math.max(worst, e / RUNS)
  console.log(name.padEnd(26) + String(n).padStart(7) + '  ' + pct(net / RUNS) + '  ' + pct(t / RUNS) + '  ' + pct(e / RUNS))
}
// The CI case: check after every signal and stop at the first approval.
let peekT = 0, peekE = 0
const peekRuns = Math.min(RUNS, 1000)
for (let i = 0; i < peekRuns; i++) {
  const xs = []; let t = false, e = false
  for (let k = 0; k < 200; k++) {
    xs.push(rnd() < 0.5 ? 1 : -1)
    if (k >= 9 && !t) t = tstat(xs) > 1.645
    if (!e) e = logEvidence(xs) >= Math.log(1 / ALPHA)
  }
  peekT += t; peekE += e
}
worst = Math.max(worst, peekE / peekRuns)
console.log(`${'coin flip, every signal'.padEnd(26)}${'to 200'.padStart(7)}  ${'n/a'.padStart(7)}  ${pct(peekT / peekRuns)}  ${pct(peekE / peekRuns)}`)
console.log('\nReal edges correctly approved (win 45% of the time)\n')
console.log('Edge per signal'.padEnd(18) + [100, 300, 1000].map(n => `${n} signals`.padStart(14)).join(''))
for (const [name, mu] of Object.entries(edge)) {
  const draw = two(0.45, (mu + 0.55) / 0.45, 1)
  console.log(name.padEnd(18) + [100, 300, 1000].map(n => {
    let ok = 0; const runs = Math.min(RUNS, 600)
    for (let i = 0; i < runs; i++) ok += edgeTest(solo(draw)(n)).status === 'proven'
    return pct(ok / runs).padStart(14)
  }).join(''))
}
console.log(`\nWorst false approval rate: ${(worst * 100).toFixed(1)}%`)
if (worst > ALPHA) { console.error('The edge test approves too many no-edge strategies.'); process.exitCode = 1 }
