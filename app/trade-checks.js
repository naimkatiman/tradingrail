// Three checks under the Checkup, the same three the command-line audit prints for a trade list:
// did the later trades clear a 1.5 Sharpe, how deep could the drawdown go if the next trades look
// like these, and did the timing beat random trades in the same market. Results stay in the
// account's own currency. The random comparison needs candles for the traded market, so without
// them the chip says what to add.
import { tradeSummary, tradeSharpeSentence } from '../lib/trade-summary.js'
import { randomHolds, holdsSentence, marketMove } from '../lib/random-holds.js'
import { clockCheck, clockSentence, costInExport, costSentence } from '../lib/clock-check.js'
import { escape, icon } from './ui.js'
import { money } from './trade-review.js'

const two=x=>x.toFixed(2)
const pct=x=>(x*100).toFixed(1)+'%'
const cache=new WeakMap()

// One answer per imported trade list and price file, so paging and lens changes cost nothing.
function checks(trades,market,fills){
  let held=cache.get(trades)
  if(held&&held.market===market&&held.fills===fills)return held.out
  const summary=tradeSummary(trades)
  const symbols=new Set(trades.map(t=>t.symbol))
  const priced=market?.bars?.length&&symbols.has(market.symbol)
  let random=null,failed=''
  // Each check stands alone: one that cannot run leaves the others as they are.
  const quiet=fn=>{try{return fn()}catch{return null}}
  let clock=null,move=null
  if(priced){
    try{random=randomHolds(trades,market)}catch(err){failed=err.message}
    move=quiet(()=>marketMove(trades,market))
    clock=quiet(()=>clockCheck(trades,fills,market))
  }
  const cost=fills?quiet(()=>costInExport(trades,fills)):null
  const out={summary,random,failed,symbols:[...symbols],other:market?.bars?.length&&!priced?market.symbol:'',clock,move,cost}
  cache.set(trades,{market,fills,out})
  return out
}

function sharpeChip(g){
  if(!g)return ['Nothing to test','flat']
  return g.status==='pass'?['Sharpe '+two(g.sharpe)+' passes','gain']:g.status==='below'?['Sharpe '+two(g.sharpe)+' below '+two(g.minSharpe),'loss']:
    g.status==='luck'?['Sharpe '+two(g.sharpe)+' could be luck','warn']:['Too little unseen data','flat']
}
function stressChip(s){
  if(!s)return ['Needs 30 trades','flat']
  if(!(s.drawdown95>0))return ['No drawdown in 95% of runs','gain']
  return [s.losing>=0.25?'Ends at or below zero in '+pct(s.losing):'Drawdown past '+money(-s.drawdown95)+' in 5%',s.losing>=0.25?'loss':'warn']
}
function stressSentence(s){
  if(!s)return 'Too few trades to resample: 30 closed trades are needed.'
  return `Drawn 1,000 times in blocks of five trades, assuming the next trades look like these: drawdown ${money(-s.drawdownMedian)} typical, deeper than ${money(-s.drawdown95)} in 5% of runs, and the total ends at or below zero in ${pct(s.losing)}. This reuses your own trades, so it shows how much the record owed to the order they came in, not what the market will do next.`
}
function randomChip(e,failed){
  if(failed)return ['Could not compare','flat']
  if(!e)return ['Add prices to compare','flat']
  return e.status==='beats'?['Beats random trades','gain']:e.status==='matches'?['No better than random','warn']:
    e.status==='losing'?['Loses after costs','loss']:['Too few trades','flat']
}
function randomText(e,failed,symbols,other){
  if(failed)return 'Could not compare: '+failed
  if(e)return holdsSentence(e)
  const named=symbols.length===1?symbols[0]:'the traded market'
  const now=other?`The price file is for ${other}, and these trades are for ${symbols.slice(0,3).join(', ')}. `:''
  return `${now}Import again with candles for ${named} beside the trades (Review trades, Price history), and the whole set of trades is slid to 1,000 random moments in that market to see whether the timing added anything.`
}
const chip=(key,title,[text,tone],said)=>`<li class="ev-chip" data-ev="${key}" data-tone="${tone}" title="${escape(said)}">
  <span>${title}</span><b>${escape(text)}</b></li>`

export function tradeChecks(ctx){
  const trades=ctx.data.trades
  // A broker demo is settled deals in broker units, not a strategy's record, so it gets no verdicts.
  if(!trades?.length||ctx.data.broker)return ''
  // A check that cannot run must never take the rest of the Checkup down with it.
  let found
  try{found=checks(trades,ctx.data.market,ctx.data.fills??null)}catch{return ''}
  const {summary,random,failed,symbols,other,clock,move,cost}=found
  const gate=summary.sharpeGate
  const gateSaid=gate?tradeSharpeSentence(gate,{verdict:false}):'No closed trades to judge.'
  const stressSaid=stressSentence(summary.stress)
  const moved=move?` Over the same stretch the market itself moved ${(move.move>=0?'+':'')+(move.move*100).toFixed(1)}%.`:''
  const randomSaid=randomText(random,failed,symbols,other)+(random?moved:'')
  // A clock that does not match makes the random-trade and entry-hour results wrong, so it comes
  // first and in full. A list that charged almost nothing is the other result that misleads.
  const warn=clock&&clock.status!=='match'?clockSentence(clock):cost?.tiny?costSentence(cost):''
  return `<div class="evidence trade-checks" data-trade-checks>
    ${warn?`<p class="ev-warn" role="note">${icon('info',16)} ${escape(warn)}</p>`:''}
    <ul class="ev-chips" aria-label="Three checks on these trades">
      ${chip('sharpe','Unseen Sharpe',sharpeChip(gate),gateSaid)}
      ${chip('stress','If trades repeat',stressChip(summary.stress),stressSaid)}
      ${chip('random','Random trades',randomChip(random,failed),randomSaid)}
    </ul>
    <details class="ev-more"><summary>What these checks found ${icon('down',15)}</summary>
      <p><b>Unseen Sharpe.</b> ${escape(gateSaid)} Each trade's net is booked on the UTC day it closed, and only the later 30% of trades count.</p>
      <p><b>If trades repeat.</b> ${escape(stressSaid)}</p>
      <p><b>Random trades.</b> ${escape(randomSaid)}</p>
      ${clock?.status==='match'?`<p><b>Clock.</b> ${escape(clockSentence(clock))}</p>`:''}
      ${cost&&!cost.tiny?`<p><b>Costs in the export.</b> ${escape(costSentence(cost))}</p>`:''}
    </details>
  </div>`
}
