import { names, multiple, amount, percent } from './ui.js'
import { tradeReview, zone } from '../lib/trade-review.js'

// Every gain and loss on the image is signed, and a figure that rounds to
// zero at the precision shown carries no sign, as on the page.
const signed=(n,format)=>{const text=format(n);return /[1-9]/.test(text)?(n>0?'+':'')+text:text.replace(/^-/,'')}

// The Checkup's finding for the image: the entry window that lost most, as a
// four-hour bucket on the trader's clock. A bucket, never a trade's time.
function weakest(rows,offset){
  if(!rows.length)return null
  const {timing,initial}=tradeReview(rows,offset)
  const g=timing[initial.timing]
  if(g.value===null||g.value>-.005)return null
  const from=String(initial.timing*4).padStart(2,'0'),to=String(initial.timing*4+4).padStart(2,'0')
  return ['Entries '+from+'–'+to+' '+zone(offset).replace(/:00$/,''),amount(g.value)]
}

// Build the image from a fixed list of aggregates. Never pass source labels,
// timestamps, symbols or individual orders to the canvas.
export function cardInfo(view,demo,r,counts,broker=false,offset=0) {
  const base={tool:names[view],sample:demo,counts,...(broker?{broker:true}:{})}
  if(view==='risk'){
    const n=r.series.length
    const change=signed(r.equityReturn,percent)
    const linked=r.series.filter(x=>Number.isFinite(x.dd)).length
    return {...base,title:counts?'Observations':'Adjusted equity change',
      value:counts?String(n):change,negative:!counts&&change.startsWith('-'),
      gauge:'Below balance',part:r.under,total:n,
      details:counts?[['Equity below',r.under],['At or above',n-r.under],['Linked samples',linked]]:
        [['Equity drawdown',signed(-r.maxDD,percent)],['Balance drawdown',signed(-r.balanceDD,percent)],['Max open loss',signed(-r.worstFloat,amount)]],
      foot:counts?'Observed snapshots only':n+' snapshots · Account currency · Snapshots only'}
  }
  if(view==='journal'){
    const n=r.rows.length,worst=counts?null:weakest(r.rows,offset)
    // finding: the first detail is the window that lost most, drawn as a loss.
    return {...base,...(worst?{finding:true}:{}),title:broker?(counts?'Settled deals':'Settled P&L'):counts?'Closed positions':'Reported net result',value:counts?String(n):signed(r.net,amount),
      negative:!counts&&signed(r.net,amount).startsWith('-'),gauge:'Positive',part:r.wins,total:n,
      details:counts?[['Positive',r.wins],['Zero or loss',n-r.wins],['Flagged',r.flagged]]:
        [worst??[broker?'Deals':'Positions',n],['Drawdown',signed(-r.drawdown,amount)],['Flagged',r.flagged]],
      foot:counts?'Flags can overlap positive or losing trades':broker?'Account currency · Settled demo deals':'Account currency · Closed positions only'}
  }
  const s=r.summary,practice=view==='replay'
  const unit=practice?'attempts':'signals'
  const title=counts?(practice?'Completed attempts':'Signals reviewed'):(practice?'Practice net':'After trading costs')
  const details=counts?
    [['Positive',s.wins],['Zero or loss',s.n-s.wins],['Unscored',s.total-s.n]]:
    [['Before costs',s.n?multiple(s.gross):'–'],['Costs',s.n?multiple(-s.cost||0):'–'],['Drawdown',s.n?multiple(-s.drawdown||0):'–']]
  const status=s.n+' of '+s.total+' '+unit+' scored'
  const note=practice&&r.position?' · One open position':''
  return {...base,title,value:counts?String(s.total):s.n?multiple(s.net):'–',negative:!counts&&s.net<0,
    gauge:'Positive',part:s.wins,total:s.n,details,
    foot:status+note+(counts?'':' · 1R = planned risk')}
}

export function cardLabel(info) {
  const ratio=info.total?info.part+' of '+info.total:'No observations'
  const fields=info.details.map(([label,v])=>label+' '+v)
  return [info.tool,info.broker?'StocksTrader demo':info.sample?'Synthetic data':'Local data',info.title+' '+info.value,info.gauge+' '+ratio,...fields,info.foot,'Research only'].join('. ')
}
