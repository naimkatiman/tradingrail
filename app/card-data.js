import { names, multiple, amount, percent } from './ui.js'

// Build the image from a fixed list of aggregates. Never pass source labels,
// timestamps, symbols or individual orders to the canvas.
export function cardInfo(view,demo,r,counts,broker=false) {
  const base={tool:names[view],sample:demo,counts,...(broker?{broker:true}:{})}
  if(view==='risk'){
    const n=r.series.length
    const linked=r.series.filter(x=>Number.isFinite(x.dd)).length
    // A figure that rounds to zero at the precision shown carries no sign, as on the page.
    const bare=text=>/[1-9]/.test(text)?text:text.replace(/^-/,'')
    const change=bare(percent(r.equityReturn))
    return {...base,title:counts?'Observations':'Adjusted equity change',
      value:counts?String(n):change,negative:!counts&&r.equityReturn<0&&/[1-9]/.test(change),
      gauge:'Below balance',part:r.under,total:n,
      details:counts?[['Equity below',r.under],['At or above',n-r.under],['Linked samples',linked]]:
        [['Equity drawdown',bare(percent(-r.maxDD))],['Balance drawdown',bare(percent(-r.balanceDD))],['Max open loss',bare(amount(-r.worstFloat))]],
      foot:counts?'Observed snapshots only':n+' snapshots · Account currency · Snapshots only'}
  }
  if(view==='journal'){
    const n=r.rows.length
    return {...base,title:broker?(counts?'Settled deals':'Settled P&L'):counts?'Closed positions':'Reported net result',value:counts?String(n):amount(r.net),
      negative:!counts&&r.net<0,gauge:'Positive',part:r.wins,total:n,
      details:counts?[['Positive',r.wins],['Zero or loss',n-r.wins],['Flagged',r.flagged]]:
        [[broker?'Deals':'Positions',n],['Drawdown',amount(-r.drawdown)],['Flagged',r.flagged]],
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
