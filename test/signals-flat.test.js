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

// Lite's flat drawing on a stand-in host: it writes its picture into the
// svg's innerHTML, so the marks can be read back without a browser.
function draw({width=1440,height=930,small=false}={}){
  const noop=()=>{}
  const node=()=>({style:{setProperty:noop},classList:{add:noop,remove:noop,contains:()=>false,toggle:noop},dataset:{},setAttribute:noop,removeAttribute:noop,addEventListener:noop,removeEventListener:noop})
  const svg={innerHTML:''}
  const host={...node(),clientWidth:width,clientHeight:height,querySelector:()=>svg,parentElement:node(),ownerDocument:{defaultView:{requestAnimationFrame:noop}}}
  const targets={tag:node(),kinds:[node(),node(),node(),node()],rows:[node(),node(),node(),node()],relay:[]}
  const handlers={current:()=>0,select:noop,quiet:noop,hover:noop,lean:noop,flat:noop,veiled:()=>true,half:()=>0,lead:()=>0,aside:()=>0,roof:()=>0,
    small:phone=>phone||small,row:phone=>phone||small,inset:({width:w})=>w<700?{top:200,bottom:180,left:8,right:10}:{top:200,bottom:140,left:43,right:43}}
  const saved=globalThis.ResizeObserver
  globalThis.ResizeObserver=class{observe(){}disconnect(){}}
  try{
    const chart=signalChart(host,targets,handlers)
    const model=signalModel(chartData(ctx,r).points)
    chart.set(model)
    return {svg:svg.innerHTML,model}
  }finally{globalThis.ResizeObserver=saved}
}

// Evidence: the 3D lane drew time exits at full width while Lite still drew them at half width.
test('Lite draws every lane mark at one width, as the 3D lane does: the row says how a trade closed',()=>{
  const {svg,model}=draw()
  const widths=Array.from(svg.matchAll(/<rect class="sp-mark (?:gain|loss)[^"]*" x="[^"]*" y="[^"]*" width="([^"]*)"/g),m=>+m[1])
  assert.equal(widths.length,model.n)
  const kinds=new Set(model.kind)
  assert.ok(kinds.has('time')&&kinds.has('target')&&kinds.has('stop'))
  assert.equal(new Set(widths).size,1,'widths by kind: '+JSON.stringify(Object.fromEntries([...kinds].map(k=>[k,[...new Set(widths.filter((_,i)=>model.kind[i]===k))]]))))
})
