// Reproduces the "Kill what fails on unseen data" table in the README: node scripts/sharpe-gate-check.mjs 3
// Each strategy: 300 signals over a year, held 1 to 3 days, wins 1.5R with chance p or loses 1R.
// A family is N strategies tried; it counts as a pass if any one of them passes the gate.
import { sharpeGate } from '../lib/sharpe-gate.js'
let s=+process.argv[2]||3;const u=()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}
const g=()=>Math.sqrt(-2*Math.log(1-u()))*Math.cos(2*Math.PI*u())
const t0=Date.UTC(2026,0,1),D=864e5
// n signals over a year; hold 1-3 days; net in R: win 1.5 or lose 1 with win prob p (no-edge p=0.4 => mean 0)
function strat(p,n=300,cost=0){const rows=[];for(let k=0;k<n;k++){const t=t0+Math.floor(u()*365*D);const at=t+D*(1+Math.floor(u()*3));rows.push({t,at,net:(u()<p?1.5:-1)-cost})}return rows}
for(const [name,p] of [['no edge',0.4],['edge +0.10R',0.44],['edge +0.25R',0.5]]){
 for(const N of [1,20,100]){let any=0;const R=200
  for(let r=0;r<R;r++){let ok=false;for(let k=0;k<N;k++){if(sharpeGate(strat(p),{trials:N,minSharpe:1.5}).status==='pass'){ok=true;break}}if(ok)any++}
  let naive=0;for(let r=0;r<R;r++){let ok=false;for(let k=0;k<N;k++){if(sharpeGate(strat(p),{trials:1,minSharpe:1.5}).status==='pass'){ok=true;break}}if(ok)naive++}
  console.log(name.padEnd(13),'tries',String(N).padStart(3),'any passes, tries counted',(100*any/R).toFixed(1)+'%','| ignoring tries',(100*naive/R).toFixed(1)+'%')}}
// typical annual sharpe of each
for(const [name,p] of [['no edge',0.4],['edge +0.10R',0.44],['edge +0.25R',0.5]]){let a=0;for(let r=0;r<200;r++)a+=sharpeGate(strat(p),{}).sharpe/200;console.log(name,'mean unseen sharpe',a.toFixed(2))}
// A short unseen part: how often a no-edge strategy clears 1.5 on the bar alone, and passes the gate.
for(const span of [200,365,1200]){let pass=0,over=0;const R=2000
 for(let r=0;r<R;r++){const rows=[];for(let k=0;k<span;k++){const t=t0+Math.floor(u()*span*D);rows.push({t,at:t+D*(1+Math.floor(u()*3)),net:u()<.4?1.5:-1})}
  const g=sharpeGate(rows);if(g.status==='pass')pass++;if(g.sharpe>1.5)over++}
 console.log('no edge, unseen about',Math.round(span*.3),'days: Sharpe over 1.5',(100*over/R).toFixed(1)+'%','passes gate',(100*pass/R).toFixed(1)+'%')}
