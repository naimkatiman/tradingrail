// Reproduces the "Did it beat random entries?" table in the README: node scripts/random-entries-check.mjs 11 60
// Hourly gold-like prices with 18% yearly swings, 126 signals over 126 days, 2% stop, 1.5R target, 10-day limit.
// Arguments: seed, runs per row. The price model is ours, so read the figures as a size, not an exact rate.
import { verifySignals } from '../lib/proof.js'
import { edgeTest, asBets } from '../lib/edge.js'
import { randomEntries } from '../lib/random-entries.js'
let s=Number(process.argv[2]||7);const u=()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}
const g=()=>Math.sqrt(-2*Math.log(1-u()))*Math.cos(2*Math.PI*u())
function market(annual,days,vol=.18){const step=36e5,n=days*24,dt=1/(252*24),mu=Math.log(1+annual)-vol*vol/2;let lp=Math.log(2000);const bars=[];const t0=Date.UTC(2026,0,1)
 for(let i=0;i<n;i++){const o=Math.exp(lp);let hi=o,lo=o,x=lp;for(let k=0;k<4;k++){x+=mu*dt/4+vol*Math.sqrt(dt/4)*g();const p=Math.exp(x);hi=Math.max(hi,p);lo=Math.min(lo,p)}lp=x;bars.push({t:t0+i*step,o,h:hi,l:lo,c:Math.exp(x)})}
 return {bars,step,symbol:'XAUUSD'}}
function signals(m,n,stopPct,side,peek=0){const out=[];const b=m.bars;for(let k=0;k<n;k++){let i=24+Math.floor(u()*(b.length-24*12));let d=side==='buy'?1:u()<.5?1:-1
 if(peek){ // planted edge: with probability peek, pick the side of the next 6 hours
   if(u()<peek)d=b[i+48].c>b[i].o?1:-1}
 const e=b[i].o;out.push({id:'S'+k,t:b[i].t,symbol:'XAUUSD',dir:d,kind:'market',entry:e,stop:e*(1-d*stopPct),target:e*(1+d*stopPct*1.5),until:b[i].t+10*864e5,edited:false})}
 return out.sort((a,b)=>a.t-b.t)}
const cases=[['flat, buys',0,'buy',0],['+60%, buys',.6,'buy',0],['+30%, buys',.3,'buy',0],['flat, planted 60%',0,'both',.6],['+60%, planted 60%',.6,'both',.6]]
const R=+process.argv[3]||60
for(const [name,annual,side,peek] of cases){let luck=0,beat=0,ry=0,rr=0;const t=Date.now()
 for(let k=0;k<R;k++){const m=market(annual,126);const sig=signals(m,126,.02,side,peek);const rows=verifySignals(sig,m,{minutes:43200});
  if(edgeTest(asBets(rows)).status==='proven')luck++;const e=randomEntries(rows,m,{minutes:43200},{rounds:1000});if(e.status==='beats')beat++;ry+=e.yours;rr+=e.random}
 console.log(name.padEnd(26),'luck pass',(100*luck/R).toFixed(0)+'%','beat-random pass',(100*beat/R).toFixed(0)+'%','yours',(ry/R).toFixed(2),'random',(rr/R).toFixed(2),((Date.now()-t)/R).toFixed(0)+'ms/run')}
