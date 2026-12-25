import test from 'node:test'
import assert from 'node:assert/strict'
import { journal } from '../lib/portfolio.js'
import { tradeReview,contribution,reviewCSV } from '../lib/trade-review.js'

const hour=3600000
function row(id,open,time,net,lots=1,symbol='A') {
  return {id:String(id),open:open*hour,t:time*hour,symbol,net,lots,dir:1}
}
const earlier=Array.from({length:5},(_,i)=>row(i,i,i+.5,1))

test('timing uses the opening hour, keeps all results and links the exact sorted row',()=>{
  const {rows}=journal([row('late',4,5,3),row('long',3.99,20,-100),row('last',20,21,0),row('win',0,1,20)])
  const profile=tradeReview(rows)
  const cell=profile.timing[profile.initial.timing]
  assert.deepEqual(cell.indices.map(i=>rows[i].id),['win','long'])
  assert.deepEqual([cell.value,cell.negative,cell.positive],[-80,-100,20])
  assert.equal(profile.timing[1].value,3)
  assert.equal(profile.timing[2].value,null)
  assert.equal(profile.timing[5].value,0)
  assert.equal(profile.size[0].value,null)
})

test('a size cap counts foregone wins and smaller losses without changing reported net',()=>{
  const {rows,net}=journal([...earlier,row('a',7,8,100,2),row('b',7,9,-80,2)])
  const before=JSON.stringify(rows)
  const {size,eligible}=tradeReview(rows)
  assert.equal(eligible,2)
  assert.equal(size[0].value,-10)
  assert.deepEqual([size[0].positive,size[0].negative],[40,-50])
  assert.equal(size[2].value,-5)
  assert.equal(size[4].value,0)
  assert.deepEqual(size[4].indices,[])
  assert.equal(net,25)
  assert.equal(JSON.stringify(rows),before)
  assert.equal(contribution('size',size[0],rows[6]),40)
})

test('no lookahead through overlapping trades, ties or cross-symbol positions',()=>{
  const set=[...earlier.slice(0,4),row(10,4,6,20,1),row(11,4,7,50,1),
    row(12,4,5,-50,1,'B'),row(13,6,8,-20,4)]
  assert.equal(tradeReview(journal(set).rows).size[0].value,null)
  assert.equal(tradeReview(journal([...set,row(14,5,5.1,4)]).rows).size[0].value,15)
})

test('absent costs stay unknown, signed credits and explicit zeros survive a local export',()=>{
  const {rows}=journal([
    {...row('a',0,3,8.5),charges:{commission:-2,fee:-.5,swap:1}},
    {...row('-1',0,4,4),charges:{commission:0,fee:null,swap:null}},
    row('b',1,5,9.5)
  ])
  const {costs}=tradeReview(rows)
  assert.deepEqual(costs.map(g=>g.value),[-2,-.5,1])
  assert.deepEqual(costs[0].indices,[0,1])
  assert.deepEqual(costs[2].indices,[0])
  const csv=reviewCSV('costs',costs[0],rows,false)
  assert.equal(csv.trim().split('\n').length,3)
  assert.ok(csv.includes('"\u0027-1"'))
  assert.ok(!csv.includes('"b"'))
  assert.deepEqual(tradeReview([row('n',0,1,15)]).costs.map(c=>c.value),[null,null,null])
})

test('roundoff at a decimal lot boundary does not introduce a phantom size change',()=>{
  const rows=journal([...earlier.map(r=>({...r,lots:.7})),row('same',5,6,30,1.05)]).rows
  assert.deepEqual(tradeReview(rows).size[2].indices,[])
})

test('entry windows follow the trader clock without changing any result', () => {
  const {rows}=journal([row('a',4,5,10),row('b',3.5,6,-4),row('c',23.75,24.5,7)])
  const utc=tradeReview(rows), kl=tradeReview(rows,480), ny=tradeReview(rows,-300), india=tradeReview(rows,330)
  assert.equal(utc.timing[1].label,'04:00 – 08:00 UTC')
  assert.equal(kl.timing[3].label,'12:00 – 16:00 UTC+08:00')
  assert.equal(ny.timing[0].label,'00:00 – 04:00 UTC−05:00')
  // 04:00 UTC is 12:00 in Kuala Lumpur and 23:00 the day before in New York.
  assert.deepEqual(kl.timing[3].indices.map(i=>rows[i].id),['a'])
  assert.deepEqual(kl.timing[2].indices.map(i=>rows[i].id),['b'])
  assert.deepEqual(ny.timing[5].indices.map(i=>rows[i].id),['a','b'])
  // 23:45 UTC + 5:30 is 05:15, a half-hour zone near midnight.
  assert.deepEqual(india.timing[1].indices.map(i=>rows[i].id),['c'])
  const total=p=>p.timing.reduce((a,g)=>a+(g.value??0),0)
  for(const p of [kl,ny,india])assert.equal(total(p),total(utc))
  assert.deepEqual(kl.costs,utc.costs)
  assert.deepEqual(kl.size,utc.size)
  assert.throws(()=>tradeReview(rows,900),/offset/)
  assert.throws(()=>tradeReview(rows,1.5),/offset/)
})

test('a day stop skips the entries after the rule triggers, on the trader clock', async () => {
  const { tradeReview } = await import('../lib/trade-review.js')
  const h = 36e5, t0 = Date.UTC(2026, 0, 5, 1)
  const rows = [
    { open: t0, t: t0 + h, net: -10 },
    { open: t0 + 2 * h, t: t0 + 3 * h, net: -20 },
    { open: t0 + 4 * h, t: t0 + 5 * h, net: 50 },
    { open: t0 + 6 * h, t: t0 + 7 * h, net: -5 },
    { open: t0 + 24 * h, t: t0 + 25 * h, net: 30 }
  ]
  const { stop, medianLoss } = tradeReview(rows, 0)
  assert.equal(medianLoss, 10)
  const by = Object.fromEntries(stop.map(g => [g.short, g]))
  // One loss: the next three entries that day are skipped; skipping them changes net by -(-20+50-5).
  assert.deepEqual(by['1 loss'].indices, [1, 2, 3]); assert.equal(by['1 loss'].value, -25)
  assert.deepEqual(by['2 losses'].indices, [2, 3]); assert.equal(by['2 losses'].value, -45)
  assert.equal(by['2 losses'].positive, 5); assert.equal(by['2 losses'].negative, -50)
  assert.deepEqual(by['3 losses'].indices, []); assert.equal(by['3 losses'].value, 0)
  // Down 30 = 3 median losses after the second close.
  assert.deepEqual(by['3× median loss'].indices, [2, 3])
  // A trade still open when the loss closes is not skipped.
  const overlap = tradeReview([{ open: t0, t: t0 + 3 * h, net: -10 }, { open: t0 + h, t: t0 + 2 * h, net: 40 }], 0).stop[0]
  assert.deepEqual(overlap.indices, [])
  // Days follow the trader's clock: at UTC+08:00 the 01:00 UTC entry and the next day's are on different days.
  const kl = tradeReview(rows, 480).stop[0]
  assert.deepEqual(kl.indices, [1, 2, 3])
  // Skipped trades add up exactly to the change shown.
  for (const g of stop) assert.equal(g.value, g.indices.reduce((s, i) => s - rows[i].net, 0))
})
