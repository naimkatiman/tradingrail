import test from 'node:test'
import assert from 'node:assert/strict'
import { rail, railTall } from '../app/rail.js'
import { signed } from '../app/minus.js'

const spans=svg=>[...svg.matchAll(/<text class="rail-tick" x="([\d.]+)"[^>]*>([^<]+)</g)].map(m=>[+m[1]-m[2].length*3.5,+m[1]+m[2].length*3.5,m[2]])

test('the rail keeps its block whole at both ends and drops the marks the block would cover',()=>{
  for(const w of [330,900])for(const at of [0,w/2,w]){
    const ticks=[0,.25,.5,.75,1].map(u=>({x:40+u*(w-60),text:'1'+u*20}))
    const out=rail({w,y:100,small:w<620,ticks,cut:{x:at,text:'13 Jan 16:00'}})
    const [,x,width]=out.match(/<g class="rail-cut"><rect x="([\d.]+)"[^>]*width="(\d+)"/).map(Number)
    assert.ok(x>=0&&x+width<=w,'the block stays on the rail')
    const marks=spans(out)
    for(const [a,b,text] of marks)assert.ok(b<=x||a>=x+width,text+' is clear of the block')
    for(let i=1;i<marks.length;i++)assert.ok(marks[i-1][1]<marks[i][0],'marks stay apart')
  }
  assert.ok(railTall(true)<railTall(false))
})

test('the named stretch is a strip above the numbers, so a tick inside it stays readable',()=>{
  const out=rail({w:900,y:100,ticks:[{x:500,text:'12'}],zone:[460,505]})
  const strip=+out.match(/<rect class="rail-zone"[^>]*height="(\d+)"/)[1],base=+out.match(/class="rail-tick" x="500.0" y="([\d.]+)"/)[1]
  assert.ok(100+strip<base-12,'the strip ends above the figures')
})

test('a negative figure on the page has a true minus, and names, dates and ranges keep their hyphen',()=>{
  for(const [from,to] of [['-6.05R','−6.05R'],['Down to -1,851.12','Down to −1,851.12'],['(-0.5%)','(−0.5%)'],['+1.00R → -0.34R','+1.00R → −0.34R'],['-.5','−.5']])
    assert.equal(signed(from),to)
  for(const same of ['HG-1027','2026-01-13','12-16','after-cost','- item','UTC-05:00','−3.00'])assert.equal(signed(same),same)
})
