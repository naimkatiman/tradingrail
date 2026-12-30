// Three honest checks under a SignalProof result, one chip each: is it more
// than luck, does it beat random entries in the same market, and does the
// unseen part clear a 1.5 Sharpe. The full sentences sit in a details row.
// Random entries replay every signal hundreds of times, so that chip fills in
// shortly after the screen settles, and only for the result still on screen.
import { edgeTest, edgeSentence, asBets } from '../lib/edge.js'
import { randomSentence } from '../lib/random-entries.js'
import { sharpeGate, sharpeSentence } from '../lib/sharpe-gate.js'
import { compareRandom, cachedRandom } from './random-cache.js'
import { escape, icon } from './ui.js'

const two=x=>x.toFixed(2)
function luckChip(e){
  return e.status==='proven'?['Unlikely to be luck','gain']:e.status==='unproven'?['Could be luck','warn']:
    e.status==='losing'?['Loses after costs','loss']:['Nothing to test','flat']
}
function randomChip(e){
  if(!e)return ['Checking…','flat']
  return e.status==='beats'?['Beats random entries','gain']:e.status==='matches'?['No better than random','warn']:
    e.status==='losing'?['Loses after costs','loss']:['Too few signals','flat']
}
function sharpeChip(g){
  return g.status==='pass'?['Sharpe '+two(g.sharpe)+' passes','gain']:g.status==='below'?['Sharpe '+two(g.sharpe)+' below '+two(g.minSharpe),'loss']:
    g.status==='luck'?['Sharpe '+two(g.sharpe)+' could be luck','warn']:['Too little unseen data','flat']
}
const chip=(key,title,[text,tone],said)=>`<li class="ev-chip" data-ev="${key}" data-tone="${tone}" title="${escape(said)}">
  <span>${title}</span><b>${escape(text)}</b></li>`

export function evidenceStrip(r){
  const luck=edgeTest(asBets(r.rows)),gate=sharpeGate(r.rows,{cutoff:r.split?.cutoff}),random=cachedRandom(r)
  const luckSaid=edgeSentence(luck),gateSaid=sharpeSentence(gate),randomSaid=random?randomSentence(random):'Comparing with random entries in the same market.'
  return `<div class="evidence" data-evidence>
    <ul class="ev-chips" aria-label="Three checks on this result">
      ${chip('luck','Luck test',luckChip(luck),luckSaid)}
      ${chip('random','Random entries',randomChip(random),randomSaid)}
      ${chip('sharpe','Unseen Sharpe',sharpeChip(gate),gateSaid)}
    </ul>
    <details class="ev-more"><summary>What these checks found ${icon('down',15)}</summary>
      <p><b>Luck test.</b> ${luckSaid} This assumes one version was tried.</p>
      <p class="ev-random"><b>Random entries.</b> ${escape(randomSaid)}</p>
      <p><b>Unseen Sharpe.</b> ${gateSaid}</p>
    </details>
  </div>`
}

let timer=0
export const cancelEvidence=()=>clearTimeout(timer)
// Fill the random-entries chip once the screen has been still for a moment.
export function fillEvidence(r,market,still=()=>true){
  clearTimeout(timer)
  if(!r||cachedRandom(r)||!document.querySelector('[data-evidence]'))return
  timer=setTimeout(()=>{
    if(!still())return
    let e,failed=null
    try{e=compareRandom(r,market)}catch(problem){failed=problem}
    if(!still())return
    const box=document.querySelector('[data-ev="random"]'),line=document.querySelector('.ev-random')
    if(!box)return
    if(failed){
      box.dataset.tone='flat'
      box.querySelector('b').textContent='Could not compare'
      box.title=failed.message
      if(line)line.innerHTML='<b>Random entries.</b> Could not compare: '+escape(failed.message)
      return
    }
    const [text,tone]=randomChip(e)
    box.dataset.tone=tone
    box.querySelector('b').textContent=text
    box.title=randomSentence(e)
    if(line)line.innerHTML='<b>Random entries.</b> '+escape(randomSentence(e))
  },700)
}
