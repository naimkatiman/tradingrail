import { reviewPanel, bucketTable, money, trend, noCurrency } from './trade-review.js'
import { tradeReview } from '../lib/trade-review.js'
import { vaultPanel, settled } from './vault.js'
import { patternPanel } from './position-review.js'
import { weekPanel,filteredPositions } from './week.js'
import { icon, small, badge, escape, metric, card, note, tone, percent, amount, stamp, statsTable, tr } from './ui.js'
import { direction, pager } from './proof-view.js'
import { frame, legend, chartData } from './charts.js'
import { flagLabels } from '../lib/portfolio.js'
import { calendarCard } from './calendar-view.js'

export function trader(ctx,r) {
  const broker=ctx.data.broker
  const receipt=broker?`<div class="demo-notice">
    <div><strong>StocksTrader demo · ${broker.currency} · ${broker.system}</strong>
    ${r.rows.length} settled · ${broker.pending} pending · ${(broker.to-broker.from)/86400000} days through ${stamp(broker.to)} UTC
    <small>Broker units and reported P&amp;L. One-time import. Only settled deals are counted.</small></div>
    <button data-action="clear">${icon('trash',16)} Clear data</button>
  </div>`:''
  const pane=ctx.journalMode||'week'
  const options=[['review','Checkup','target'],['week','Week','clock'],['pattern','Sequence','bars']]
  const switches='<div class="lab-modes journal-modes">'+options.map(([key,name,ico])=>
    `<button type="button" data-journal-mode="${key}" data-action="journal-mode" id="journal-${key}"
      aria-pressed="${key===pane}">${icon(ico,16)}${name}</button>`).join('')+'</div>'
  // The Checkup is a full stage that carries the mode switch. The other panes sit under it.
  const visual=pane==='review'?reviewPanel(switches):switches+(pane==='pattern'?patternPanel(ctx,r):weekPanel(ctx,r.rows))
  // Signed like the Checkup above, so one amount never reads two ways.
  // A drawdown that prints 0.00 carries no sign and no loss colour.
  const m = metric(broker?'Settled P&L':'Reported net',money(r.net),broker?.currency??noCurrency(ctx.data.demo),trend(r.net))+
    metric('Win rate',percent(r.rate),r.wins+' of '+r.rows.length+(broker?' deals':' positions'))+
    metric(broker?'Flagged deals':'Flagged positions',r.flagged,'Each counted once')+
    metric('Max drawdown',money(-r.drawdown),broker?'Settled deals only':'Closed positions only',trend(-r.drawdown))
  const graph = card('Cumulative P&L',legend(chartData(ctx,r))+frame)
  const flags=card('Patterns to review',r.flags.map(x=>`<div class="flag">
    <strong>${flagLabels[x.key]}</strong> ${badge(x.coverage?x.n+' of '+x.coverage:'No evidence','neutral')}
    <p>${x.coverage?'Combined P&L '+money(x.sum):'No comparable records'}</p></div>`).join('')+
    '<p class="helper">Flags can overlap. A missing recorded stop does not establish intent.</p>',small('patterns','Explain patterns','info'))
  // The Checkup's own buckets: the stage swaps this table to the lens it shows.
  const review=ctx.review??null,lens=pane==='review'&&review?review.lens:'timing',groups=tradeReview(r.rows,ctx.offset??0)[lens]
  const sessions=bucketTable(lens,groups,pane==='review'?review?.group?.[lens]??-1:-1,broker)
  const {chosen:group,label}=filteredPositions(ctx,r)
  const chosen=ctx.flagged?group.filter(x=>x.flags.length):group
  const filter=label?`<div class="subset">${label}<button data-action="all-positions" type="button">All positions</button></div>`:''
  const rows=[...chosen].reverse().slice(ctx.page*10,ctx.page*10+10).map(x=>tr([
    stamp(x.open),stamp(x.t),escape(x.symbol),direction(x.dir),x.lots,
    '<b class="'+trend(x.net)+'">'+money(x.net)+'</b>',x.flags.map(key=>badge(flagLabels[key],'neutral')).join(' ')||'–',
    `<button class="review-position" type="button" data-action="inspect-position" data-index="${r.rows.indexOf(x)}" aria-label="Review position ${escape(x.id)}">Review</button>`
  ])).join('')
  const table=card(broker?'Settled deals':'Position journal',filter+(rows?statsTable(['Opened','Closed','Market','Side',broker?'Units':'Lots',broker?'P&L':'Net','Flags','Review'],rows):'<p class="empty">No matching positions.</p>')+pager(ctx,chosen.length),
    '<label class="checkbox"><input type="checkbox" id="flagged" '+(ctx.flagged?'checked':'')+'> Flagged only</label>','journal-table')
  return (pane==='review'?visual:receipt+visual)+`<div class="dna-below">${pane==='review'?receipt:''}<div class="metrics">${m}</div><div class="pair">${graph+flags}</div>${calendarCard(ctx,r)}${sessions+table}</div>`
}

// Signed at the precision shown: a figure that rounds to zero carries no sign, a gain carries a plus.
// A missing figure (null after a loss of capital) prints as missing, never as zero.
const signedAt=show=>n=>{if(!Number.isFinite(n))return show(n);const s=show(Math.abs(n));return /[1-9]/.test(s)?(n<0?'-':'+')+s:s}
const signedAmount=signedAt(amount),signedShare=signedAt(percent)
// A figure that prints as zero carries no gain or loss colour either.
const riskTone=(text,n)=>/[1-9]/.test(text)?tone(n):''
const riskMetric=(label,show,n,detail)=>{const text=show(n);return metric(label,text,detail,riskTone(text,n))}

export function risk(ctx,r) {
  const m=riskMetric('Equity change',signedShare,r.equityReturn,'Adjusted for cash flows')+
    riskMetric('Equity drawdown',signedShare,-r.maxDD,'Largest observed decline')+
    metric('Balance drawdown',signedShare(-r.balanceDD),'Closed balance only')+
    riskMetric('Largest open loss',signedAmount,-r.worstFloat,'Equity minus balance')
  const graph=card('Equity versus balance',legend(chartData(ctx,r))+frame)
  const flags=card('Exposure review',`<dl>
    <div><dt>Largest open loss, share of balance</dt><dd>${signedShare(-r.floatRate)}</dd></div>
    <div><dt>Equity below balance</dt><dd>${r.under} / ${r.series.length}</dd></div>
    <div><dt>Net cash flow</dt><dd>${amount(r.flow)}</dd></div>
    <div><dt>Longest gap</dt><dd>${amount(r.interval)} hours</dd></div>
    </dl><p class="helper">Losses between observations can be larger. Balance and equity by themselves cannot establish position sizing or future risk.</p>`)
  const data=ctx.data.equity
  // Listed by the equity minus balance shown, deepest open loss first.
  const list=r.series.map((x,i)=>({...x,raw:data[i],index:i,gap:data[i].equity-data[i].balance})).sort((a,b)=>a.gap-b.gap)
  const table=card('Largest open losses',statsTable(['Time · UTC','Balance','Equity','Cash flow','Equity minus balance','Below peak'],
    list.slice(10*ctx.page,10*ctx.page+10).map(x=>tr([`<button type="button" data-snapshot="${x.index}" aria-label="Show ${stamp(x.t)} on the model">${stamp(x.t)}</button>`,amount(x.raw.balance),amount(x.raw.equity),amount(x.raw.flow),signedAmount(x.gap),x.dd==null?'–':signedShare(-settled(x.dd))])).join(''))+pager(ctx,list.length))
  const warning=r.lossOfCapital||r.unknownBalance?note('Capital reached zero or less, or an external flow exhausted the observed balance. Returns stop at that point.'):''
  return vaultPanel(ctx,r)+`<div class="risk-below" id="measures"><div class="metrics">${m}</div>${warning}<div class="pair">${graph+flags}</div>${table}</div>`
}
