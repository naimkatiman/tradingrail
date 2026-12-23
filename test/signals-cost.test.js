import test from 'node:test'
import assert from 'node:assert/strict'
import { example } from '../lib/examples.js'
import { analyze } from '../lib/workspace.js'
import { defaults } from '../lib/proof.js'
import { breakEven, evenWords } from '../app/signals-even.js'
import { costPicture } from '../app/signals-cost.js'
import { multiple } from '../app/ui.js'

const data=example()

// The first screen's picture on a stand-in host.
function draw(costs,{width=900,height=460}={}){
  const attrs={},svg={innerHTML:''},moves=[]
  const host=Object.assign(new EventTarget(),{dataset:{},style:{},tabIndex:-1,clientWidth:width,clientHeight:height,classList:{add(){},remove(){}},
    setAttribute(k,v){attrs[k]=v},removeAttribute(){},querySelector:()=>svg,ownerDocument:{defaultView:{requestAnimationFrame(){}}}})
  const saved=globalThis.ResizeObserver
  globalThis.ResizeObserver=class{observe(){}disconnect(){}}
  try{
    const s=analyze('signals',data,{costs}).summary,even=breakEven(data.market,data.signals,costs)
    const chart=costPicture(host,{move:(value,done)=>moves.push([value,done])})
    chart.set({even,axis:even.axis,cells:even.cells,moved:costs.spread,max:20,net:s.net,gross:s.gross})
    return {svg:svg.innerHTML,attrs,moves,host,even,net:s.net}
  }finally{globalThis.ResizeObserver=saved}
}

test('the cost picture prints the exact result at the cost in use and the same break-even as the panel',()=>{
  for(const spread of [0,2,5,14,20]){
    const costs={...defaults,spread},p=draw(costs)
    assert.doesNotMatch(p.svg,/NaN|undefined|Infinity/,spread+' bps')
    assert.ok(p.svg.includes('>'+evenWords(p.even)+'<'),spread+' bps names the break-even')
    assert.ok(p.svg.includes('>'+spread+' bps<'),'the handle says the cost in use')
    // Spoken: the cost, the signed result and the break-even.
    assert.ok(p.attrs['aria-valuetext'].includes(multiple(p.net)+' after costs'),p.attrs['aria-valuetext'])
    assert.ok(p.attrs['aria-valuetext'].includes(evenWords(p.even)))
  }
})

test('the cost picture draws the same cells the break-even is read from, at desktop and phone sizes',()=>{
  for(const size of [{width:900,height:460},{width:350,height:360}]){
    const p=draw(defaults,size),known=p.even.cells.filter(c=>c.net!=null)
    const line=p.svg.match(/<path class="cost-net" d="([^"]+)"/)[1]
    assert.equal(line.split('L').length,known.length)
    // Cost layers are told apart by a written name, not by colour alone.
    assert.match(p.svg,/>Spread( takes this)?</)
    assert.match(p.svg,/class="zero"/)
  }
})
