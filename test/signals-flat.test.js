import test from 'node:test'
import assert from 'node:assert/strict'
import { example } from '../lib/examples.js'
import { analyze } from '../lib/workspace.js'
import { chartData } from '../app/charts.js'
import { signalModel } from '../app/signals-shape.js'
import { signalChart } from '../app/signals-flat.js'

const data=example()
const r=analyze('signals',data)
const ctx={data,view:'signals',chart:'result',lite:true}

// The chart on a stand-in host: it writes its picture into the svg's
// innerHTML, so the marks can be read back without a browser.
function draw({width=1100,height=420,model=signalModel(chartData(ctx,r).points)}={}){
  const noop=()=>{}
  const svg={innerHTML:''}
  const host={style:{setProperty:noop},classList:{add:noop,remove:noop},dataset:{},setAttribute:noop,removeAttribute:noop,addEventListener:noop,removeEventListener:noop,
    clientWidth:width,clientHeight:height,querySelector:()=>svg,parentElement:{style:{setProperty:noop}},ownerDocument:{defaultView:{requestAnimationFrame:noop}}}
  const saved=globalThis.ResizeObserver
  globalThis.ResizeObserver=class{observe(){}disconnect(){}}
  try{
    signalChart(host,{},{current:()=>0,select:noop,quiet:noop}).set(model)
    return {svg:svg.innerHTML,model}
  }finally{globalThis.ResizeObserver=saved}
}

// Evidence: .sp-grip survived only in the reduced-motion rule, and sp-reading was toggled with no rule to read it.
test('every SignalProof class the stylesheet names is written by the view, and every class the stage toggles has a rule',async()=>{
  const {readFileSync,readdirSync}=await import('node:fs')
  const dir=new URL('../app/',import.meta.url)
  const js=readdirSync(dir).filter(f=>/^signals-.*\.js$/.test(f)).map(f=>readFileSync(new URL(f,dir),'utf8')).join('\n')
  const css=readFileSync(new URL('signals.css',dir),'utf8')
  const styled=new Set(Array.from(css.matchAll(/\.(sp-[\w-]+)/g),m=>m[1]))
  const toggled=new Set(Array.from(js.matchAll(/classList\.(?:add|remove|toggle)\('(sp-[\w-]+)'/g),m=>m[1]))
  // Known, left for their own pass: .sp-sum is also read by main.js, sp-open by nothing yet.
  const later=new Set(['sp-sum','sp-open'])
  assert.deepEqual([...styled].filter(c=>!later.has(c)&&!new RegExp('[\'" ]'+c+'\\b').test(js)),[])
  assert.deepEqual([...toggled].filter(c=>!later.has(c)&&!styled.has(c)),[])
})

// A phone needs dates too: at least three, clear of one another.
test('the run dates and the R levels print under and beside the chart at every width',()=>{
  const dates=svg=>Array.from(svg.matchAll(/<text(?: class="rail-tick")?[^>]*>(\d{2} [A-Z][a-z]{2})(?: \d\d:\d\d)?<\/text>/g),m=>m[1])
  for(const size of [{},{width:350,height:420},{width:800,height:300}]){
    const {svg}=draw(size)
    assert.ok(dates(svg).length>=3,JSON.stringify(size)+' '+dates(svg))
    assert.match(svg,/<text class="sp-axis"[^>]*>0R<\/text>/)
    assert.doesNotMatch(svg,/NaN|undefined|Infinity/)
  }
})

test('a long run is drawn whole: 5,000 exits keep every trade, to the last one',()=>{
  const base=signalModel(chartData(ctx,r).points),points=Array.from({length:5001},(_,i)=>{
    const p=chartData(ctx,r).points[i?1+(i-1)%base.n:0]
    return i?{...p,t:Date.UTC(2020,0,1)+i*3600000}:p
  })
  const model=signalModel(points),{svg}=draw({model})
  assert.equal(model.n,5000)
  assert.equal((svg.match(/<rect class="sp-mark /g)||[]).length,5000)
  assert.doesNotMatch(svg,/NaN|undefined|Infinity/)
})

test('every trade mark has one width: the row says how a trade closed',()=>{
  const {svg,model}=draw()
  const widths=Array.from(svg.matchAll(/<rect class="sp-mark (?:gain|loss)[^"]*" x="[^"]*" y="[^"]*" width="([^"]*)"/g),m=>+m[1])
  assert.equal(widths.length,model.n)
  const kinds=new Set(model.kind)
  assert.ok(kinds.has('time')&&kinds.has('target')&&kinds.has('stop'))
  assert.equal(new Set(widths).size,1,'widths by kind: '+JSON.stringify(Object.fromEntries([...kinds].map(k=>[k,[...new Set(widths.filter((_,i)=>model.kind[i]===k))]]))))
})
