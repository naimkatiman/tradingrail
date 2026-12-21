import test from 'node:test'
import assert from 'node:assert/strict'
import { example } from '../lib/examples.js'
import { analyze } from '../lib/workspace.js'
import { chartData } from '../app/charts.js'
import { signalModel, dateTicks } from '../app/signals-shape.js'
import { signalChart } from '../app/signals-flat.js'
import { breakEven, depthRows } from '../app/signals-even.js'
import { defaults } from '../lib/proof.js'

const data=example()
const r=analyze('signals',data)
const ctx={data,view:'signals',chart:'result',lite:true}

// Lite's flat drawing on a stand-in host: it writes its picture into the
// svg's innerHTML, so the marks can be read back without a browser.
function draw({width=1440,height=930,small=false,depth=null,chosen=null}={}){
  const noop=()=>{}
  const node=()=>({style:{setProperty:noop},classList:{add:noop,remove:noop,contains:()=>false,toggle:noop},dataset:{},setAttribute:noop,removeAttribute:noop,addEventListener:noop,removeEventListener:noop})
  const svg={innerHTML:''}
  const host={...node(),clientWidth:width,clientHeight:height,querySelector:()=>svg,parentElement:node(),ownerDocument:{defaultView:{requestAnimationFrame:noop}}}
  const targets={tag:node(),kinds:[node(),node(),node(),node()],rows:[node(),node(),node(),node()],relay:[]}
  const handlers={current:()=>0,select:noop,quiet:noop,hover:noop,lean:noop,flat:noop,veiled:()=>true,half:()=>0,lead:()=>0,aside:()=>0,roof:()=>0,
    small:phone=>phone||small,row:phone=>phone||small,inset:({width:w,height:h})=>h<500?{top:92,bottom:100,left:340,right:112}:w<700?{top:200,bottom:180,left:8,right:10}:{top:200,bottom:140,left:43,right:43}}
  const saved=globalThis.ResizeObserver
  globalThis.ResizeObserver=class{observe(){}disconnect(){}}
  try{
    const chart=signalChart(host,targets,handlers)
    const model=signalModel(chartData(ctx,r).points,false,depth)
    if(model.depth)model.chosen=chosen
    chart.set(model)
    return {svg:svg.innerHTML,model}
  }finally{globalThis.ResizeObserver=saved}
}

// Evidence: .sp-grip survived only in the reduced-motion rule, and sp-reading was toggled with no rule to read it.
test('every SignalProof class the stylesheet names is written by the view, and every class the stage toggles has a rule',async()=>{
  const {readFileSync,readdirSync}=await import('node:fs')
  const dir=new URL('../app/',import.meta.url)
  const js=readdirSync(dir).filter(f=>/^signals-.*\.js$/.test(f)).map(f=>readFileSync(new URL(f,dir),'utf8')).join('\n')
  const css=readFileSync(new URL('signals-stage.css',dir),'utf8')
  const styled=new Set(Array.from(css.matchAll(/\.(sp-[\w-]+)/g),m=>m[1]))
  const toggled=new Set(Array.from(js.matchAll(/classList\.(?:add|remove|toggle)\('(sp-[\w-]+)'/g),m=>m[1]))
  // Known, left for their own pass: .sp-sum is also read by main.js, sp-open by nothing yet.
  const later=new Set(['sp-sum','sp-open'])
  assert.deepEqual([...styled].filter(c=>!later.has(c)&&!new RegExp('[\'" ]'+c+'\\b').test(js)),[])
  assert.deepEqual([...toggled].filter(c=>!later.has(c)&&!styled.has(c)),[])
})

// Evidence (Round 05 review): a phone printed no dates, so the run had no time scale at rest.
test('Lite prints when the run began and ended under the lane, on a wide screen and on a phone',()=>{
  const dates=svg=>Array.from(svg.matchAll(/<text class="sp-axis"[^>]*>(\d{2} [A-Z][a-z]{2})<\/text>/g),m=>m[1])
  const {model}=draw()
  for(const size of [{},{width:390,height:844},{width:320,height:640},{width:844,height:390,small:true}])
    assert.deepEqual(dates(draw(size).svg),dateTicks(model.t,model.n,2).map(t=>t.text),JSON.stringify(size))
  // The levels still print on a phone.
  assert.match(draw({width:390,height:844}).svg,/<text class="sp-axis"[^>]*>0R<\/text>/)
})

// Evidence: the 3D lane drew time exits at full width while Lite still drew them at half width.
test('Lite draws every lane mark at one width, as the 3D lane does: the row says how a trade closed',()=>{
  const {svg,model}=draw()
  const widths=Array.from(svg.matchAll(/<rect class="sp-mark (?:gain|loss)[^"]*" x="[^"]*" y="[^"]*" width="([^"]*)"/g),m=>+m[1])
  assert.equal(widths.length,model.n)
  const kinds=new Set(model.kind)
  assert.ok(kinds.has('time')&&kinds.has('target')&&kinds.has('stop'))
  assert.equal(new Set(widths).size,1,'widths by kind: '+JSON.stringify(Object.fromEntries([...kinds].map(k=>[k,[...new Set(widths.filter((_,i)=>model.kind[i]===k))]]))))
})

// Round 05: Lite, no WebGL and a lost context read the depth flat. Each sampled spread is one thin line of
// its running result after costs (signals-even.js depthRows), the chosen spread stays the filled ridge with its
// strata, and the right end names the cheapest, the break-even band and the dearest, as the 3D depth axis does.
test('Lite draws every sampled spread as its own line on the same scale and names the depth at the right end',()=>{
  const rows=depthRows(breakEven(data.market,data.signals,defaults))
  const lines=svg=>Array.from(svg.matchAll(/<path class="sp-depth (gain|loss|flat)" d="([^"]*)"\/>/g),m=>{
    const pts=m[2].slice(1).split('L').map(p=>p.split(' ').map(Number))
    return {tone:m[1],first:pts[0],last:pts.at(-1),count:pts.length}
  })
  const labels=svg=>Array.from(svg.matchAll(/<text class="sp-depth-axis"[^>]*y="([^"]*)"[^>]*>([^<]*)<\/text>/g),m=>({y:+m[1],text:m[2]}))
  const zeroOf=svg=>+svg.match(/<text class="sp-axis"[^>]*y="([^"]*)"[^>]*>0R<\/text>/)[1]-4
  // At 1.2 bps no sampled spread is the chosen one: all 21 lines are drawn.
  const wide=draw({depth:rows,chosen:1.2}),drawn=lines(wide.svg)
  assert.equal(drawn.length,rows.rows.length)
  const zero=zeroOf(wide.svg)
  drawn.forEach((line,k)=>{
    const row=rows.rows[k]
    assert.equal(line.tone,row.tone)
    assert.equal(line.count,row.x.length,'drawn point for point from the thinned ridge')
    assert.ok(Math.abs(line.first[1]-zero)<.11,'every line starts on zero')
    assert.ok(row.final>0?line.last[1]<zero:line.last[1]>zero,'spread '+row.cost+' ends on its side of zero')
  })
  // Dearer spreads end lower: the depth reads as an ordered stack at the right end.
  for(let k=1;k<drawn.length;k++)assert.ok(drawn[k].last[1]>drawn[k-1].last[1])
  assert.deepEqual(labels(wide.svg).map(l=>l.text),['20 bps','11–12','0 bps'])
  const at=text=>labels(wide.svg).find(l=>l.text===text).y-4
  assert.ok(Math.abs(at('20 bps')-drawn.at(-1).last[1])<.11&&Math.abs(at('0 bps')-drawn[0].last[1])<.11&&Math.abs(at('11–12')-zero)<.11)
  // A sampled chosen spread is the filled ridge, not a second line over it.
  assert.equal(lines(draw({depth:rows,chosen:2}).svg).length,rows.rows.length-1)
  // A phone keeps the unit and the band; the drawdown chart and a run without the sweep draw no depth.
  assert.deepEqual(labels(draw({width:390,height:844,depth:rows,chosen:1.2}).svg).map(l=>l.text),['20 bps','11–12'])
  // Every level keeps its line; as on the 3D stand only zero and the ends are named (a phone: zero and the top).
  const named=svg=>Array.from(svg.matchAll(/<text class="sp-axis"[^>]*>(−?\d+R)<\/text>/g),m=>m[1])
  assert.deepEqual(named(wide.svg),['−60R','0R','60R'])
  assert.deepEqual(named(draw({width:390,height:844,depth:rows,chosen:1.2}).svg),['0R','60R'])
  assert.equal((wide.svg.match(/class="sp-level/g)||[]).length,7)
  assert.equal(lines(draw().svg).length,0)
})
