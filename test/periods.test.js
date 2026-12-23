import {test} from 'node:test'
import assert from 'node:assert/strict'
import {periods,splitContent,splitLabel} from '../app/periods.js'
import {holdout} from '../lib/research.js'
import {example} from '../lib/examples.js'
import {analyze} from '../lib/workspace.js'
import {report} from '../lib/reports.js'

test('the time divider respects simultaneous signals and unknown earlier results',()=>{
  const rows=Array.from({length:100},(_,i)=>({t:1000*i, at:1000*i+50, state:'time',net:i%2?1:-2,gross:0,cost:0}))
  rows[2].at=70100
  rows[69].t=70000
  rows[69].at=70900
  const later=[...rows,{t:120000,state:'edited',net:null},{t:400000,state:'different',net:null}]
  for(let i=15;i<=50;i+=5){
    const check=periods(later,i/100)
    assert.equal(check.samples.length,100)
    assert.deepEqual(check.split,holdout(rows,i/100))
    assert.equal(check.samples.filter(x=>x.later).length,100-check.boundary)
  }
  const r=periods(later,.3)
  assert.equal(r.boundary,69)
  assert.equal(r.split.purged,1)
  assert.equal(r.samples[2].purged,true)
  const prior=splitContent(later,.3)
  rows[2].net=1e6
  assert.equal(splitContent(later,.3),prior)
})
test('withheld periods have a clear empty state',()=>{
  assert.match(splitContent([],.3),/No comparable/)
})

test('the page says the later sample is above zero while a saved report keeps its stored status',async()=>{
  const data=example(),r=analyze('lab',data)
  assert.equal(r.split.status,'Positive holdout')
  assert.equal((await report('lab',data)).results.split.status,'Positive holdout')
  const page=splitContent(r.rows,.3)
  assert.match(page,/Later sample above zero/)
  assert.doesNotMatch(page,/Positive holdout/)
  for(const other of ['Small sample','Sign reversal','Non-positive holdout','Weaker holdout'])assert.equal(splitLabel(other),other)
})
