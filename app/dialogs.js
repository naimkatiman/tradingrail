import { impactPanel, bindImpact } from './changes.js'
import { connectCard } from './scorecard.js'
import { recordTour,connectTour } from './record-tour.js'
import { attemptReview, bindAttempt } from './attempt.js'
import { bindTimeline } from './timeline.js'
import { names, icon, button, note, small, escape, option } from './ui.js'
import { detail } from './proof-view.js'
import { recordsForm } from './record-view.js'

export const fields = {
  prices:['Price history','Midpoint OHLC candles or bid/ask ticks. CSV, TSV or MT5 text.','.csv,.tsv,.txt'],
  signals:['Signal history','Single-target CSV or Telegram Desktop JSON. Requires prices.','.csv,.tsv,.txt,.json'],
  trades:['Closed positions','Single-currency CSV, an English MT5 Positions report, an MT4 Detailed Statement, or a TradingView, freqtrade, backtesting.py or vectorbt trade list.','.csv,.txt,.tsv,.html,.htm,.json'],
  equity:['Equity history','Balance, equity and any external cash flows. CSV or TSV.','.csv,.tsv,.txt']
}
export const requirements = {market:'Dated ECB rates are included. No file is needed.',signals:'Add price history and signals for the same market.',lab:'Add candle history to test rules, or ticks and their signals.',journal:'Add an MT4 Detailed Statement, an MT5 positions report, a TradingView or freqtrade trade list, or a trades CSV.',risk:'Add balance and equity observations with cash flows.',replay:'Add a price history file with at least two observations.'}

const routes = {
  signals:['Test my signals',['prices','signals']],
  lab:['Test a strategy',['prices']],
  replay:['Practice',['prices']],
  journal:['Review trades',['trades','prices']],
  risk:['Check equity',['equity']],
  all:['Mix files',['prices','signals','trades','equity']]
}
// Slots a route shows but does not need. Candles beside trades let the Checkup compare them with
// random trades in the same market.
const optional = {journal:['prices']}
const optionalHints = {prices:'Optional · candles for the same market, to compare with random trades'}
const symbols = {prices:'chart',signals:'signals',trades:'journal',equity:'risk'}
const hints = {prices:'Price CSV · Candles or bid/ask ticks',signals:'Signal CSV or Telegram JSON',trades:'MT4, MT5, TradingView or freqtrade, or trade CSV',equity:'Balance, equity and cash flows'}

function importForm(view) {
  const inputs=Object.entries(fields).map(([key,[title,,accept]])=>`
    <section class="drop-slot" data-slot="${key}">
      <label class="drop-zone">
        <span class="file-icon">${icon(symbols[key],23)}</span>
        <span class="file-label"><b>${title}</b><small>${hints[key]}</small></span>
        <span class="pick">${icon('plus',20)}</span>
        <input id="file-${key}" name="${key}" aria-label="Choose ${title.toLowerCase()}" type="file" accept="${accept}">
      </label>
      <div class="file-alt">
        <button type="button" data-action="template" data-key="${key}">${icon('export',14)} CSV example</button>
        ${key==='trades'?'<button data-action="template" data-key="itemized" type="button">With charges</button>':''}
        ${key==='prices'?'<button data-action="template" data-key="ticks" type="button">Tick example</button>':''}
        <button class="remove-file" data-action="remove-file" data-key="${key}" type="button" hidden>Remove</button>
      </div>
    </section>`).join('')
  return `<form id="import-form">
    <div class="purpose"><label for="use-case">I want to</label>
      <select id="use-case">${Object.entries(routes).map(([id,[label]])=>option(id,label,view)).join('')}</select></div>
    <div class="drops">${inputs}</div>
    <details class="file-options"><summary>${icon('settings',16)} Clock and price settings ${icon('down',16)}</summary>
      <div class="settings-grid">
        <label>Symbol if missing<input name="symbol" type="text" placeholder="XAUUSD" maxlength="24"></label>
        <label>Local offset in minutes<input type="number" name="offset" value="0" min="-840" max="840" step="1"></label>
        <label>Bar length in seconds<input type="number" name="interval" value="0" min="0" max="2678400"></label>
      </div>
      <p class="helper">Minutes east of UTC. Use 480 for Kuala Lumpur. Explicit timezones take priority. A bar length of zero infers the interval. Supply paired bid/ask ticks or midpoint candles. For MT5 ticks, use the broker UTC offset and symbol. Each row needs both prices. Split files at clock changes.</p>
    </details>
    <details class="telegram-help"><summary>Telegram format ${icon('down',16)}</summary>
      <p>Use one exported chat. Example <code>BUY XAUUSD @ 2500 SL 2490 TP 2520</code>. Replies, zones and multiple targets are skipped. Edited signals remain unscored. Exports cannot prove deleted posts or receipt time.</p>
      <p>Most channels write signals their own way. Choose the export above, then make a signal CSV from it to check by eye. It takes each message's first target and skips entry zones. Fix or delete any wrong row, then choose the CSV as Signal history.</p>
      <p><button class="btn" type="button" data-action="telegram-csv">${icon('export',15)} Make a signal CSV to check</button></p>
    </details>
    <div class="import-bottom">
      <div id="problem" role="alert"></div>
      <label class="remember-line"><input type="checkbox" name="remember"> Remember these files in this browser, so they reopen next time. Leave this off on a shared computer.</label>
      <small class="safe-line">${icon('lock',14)} Only on this device · 24 MiB per file</small>
      <div class="dialog-actions"><span class="file-tally" role="status"></span><button type="submit" class="btn primary">Load workspace ${icon('arrow')}</button></div>
      <small>Replaces open data and practice history.</small>
    </div>
    </form>`
}

export function syncImport(form) {
  const mode=form.querySelector('#use-case').value
  const needed=routes[mode][1],spare=optional[mode]??[]
  let count=0
  for(const key of Object.keys(fields)){
    const slot=form.querySelector('[data-slot="'+key+'"]')
    const file=slot.querySelector('input').files[0]
    slot.hidden=!needed.includes(key)
    slot.classList.toggle('selected',Boolean(file))
    slot.querySelector('.remove-file').hidden=!file
    slot.querySelector('small').textContent=file?file.name:spare.includes(key)?optionalHints[key]:hints[key]
    slot.querySelector('.pick').innerHTML=icon(file?'check':'plus',20)
    if (!slot.hidden && file) count++
  }
  form.querySelector('.telegram-help').hidden=!needed.includes('signals')
  // Optional slots go last in the page itself, so keyboard order matches what is seen.
  const drops=form.querySelector('.drops')
  for(const key of [...Object.keys(fields).filter(k=>!spare.includes(k)),...spare])drops.append(form.querySelector('[data-slot="'+key+'"]'))
  const required=needed.length-spare.length
  form.querySelector('.file-tally').textContent=mode==='all'?count+' selected':spare.length?count+' selected':count+' of '+required+' selected'
  form.querySelector('#problem').textContent=''
  form.querySelector('#problem').className=''
}

export function dialogContent(action,ctx,r,index) {
  switch(action) {
    case 'review-costs':return ['What changed?',impactPanel(ctx,r)]
    case 'records':return ['Public records',recordTour+recordsForm]
    case 'import':return ['Use my data',importForm(ctx.view==='market'?'all':ctx.view)]
    // The first thing a visitor sees. Its left edge is the tool rail, so each choice names the tool it opens.
    case 'welcome':return ['What do your trades say?',`<div class="welcome"><p class="welcome-lead">Start with your own files. They stay in this browser and nothing is uploaded.</p>
      <div class="welcome-choices">${[
        ['review-file','journal','Trades','Check my trades','Which hours, sizes and fees cost you money','MT5, MT4 or TradingView report, or a trades CSV'],
        ['review-signals','signals','Signals','Test a signal channel','What its calls made after trading costs','Telegram export plus price history'],
        ['spread-review','market','FX','Check my broker spread','What your broker quotes, hour by hour','MT5 tick export']
      ].map(([key,mark,tool,title,gain,file])=>`
        <button type="button" data-action="${key}"><span class="welcome-tool" aria-hidden="true">${icon(mark,22)}${tool}</span><span class="welcome-text"><b>${title}</b><span>${gain}</span><small>${file}</small></span>${icon('right')}</button>`).join('')}
      </div>
      <p class="welcome-sample"><button type="button" class="btn" data-action="dismiss">Look around with sample data first</button></p></div>`]
    case 'review-attempt':return ['Practice review',index<0?attemptReview([ctx.practiceSample],0,ctx.data.market):attemptReview(r.history,index,ctx.data.market)]
    case 'detail':return ['Signal '+escape(r.rows[index].id),detail(r.rows[index],ctx.data.market)]
    case 'source':return ['Choose a dataset',`<p>Switching datasets clears the current files and practice session. Export a report first if you need a record.</p>
      <div class="choices">${['XAUUSD','BTCUSDT'].map((key,i)=>`<button data-action="sample" data-key="${key}">${icon(i?'btc':'gold',22)} <span>${key}<small>${i?'Bitcoin / Tether':'Gold / US dollar'} · Synthetic</small></span>${icon('right')}</button>`).join('')}
      ${button('import','Import your files','import')}</div>`]
    case 'patterns':return ['How we flag positions',`<p>Compare trade sizes with the median of up to 20 positions in the same market closed before the next entry. At least five earlier positions are required.</p>
      <p>The size flag means at least twice that median. A larger entry after loss needs at least 1.5 times the median and an entry within 15 minutes of a loss.</p>
      <p>No recorded stop means a supplied stop column is blank or zero. A missing column is unknown. These observations do not establish why someone traded.</p>`]
    case 'units':return ['Risk and costs',`<p>1R is the absolute distance between planned entry and stop. If entry is 100 and stop is 98, a favorable move of 3 is +1.5R before costs.</p>
      <p>Net R deducts spread, slippage and fees. A later entry can change the result. Summed R and drawdown describe a sequence of separate ideas, without account sizing or concurrent exposure.</p>
      <p>1 basis point (bp) = 0.01%. A market order uses the first available opening price after the eligibility time. Candles cannot identify an exact fill.</p>
      <a href="./docs/methodology.md" target="_blank" rel="noopener">See the full methodology ${icon('arrow',14)}</a>`]
    case 'export':return ['Export report',`<section class="report-preview">
      <div class="report-toolbar">
        <h3>PNG preview</h3>
        <div class="card-mode" role="group" aria-label="Image contents">
          <button type="button" data-card-mode="full">Results</button>
          <button type="button" data-card-mode="counts">Counts only</button>
        </div>
      </div>
      <div class="card-window" id="card-window" role="group" aria-label="Report image">
        <canvas width="1440" height="960" id="evidence-image" role="img"></canvas>
      </div>
      <div class="card-inspect">
        <span class="card-coverage"></span>
        <button type="button" id="inspect-image" aria-controls="card-window" aria-pressed="false">Enlarge</button>
      </div>
      <div class="export-buttons">
        <div><button class="btn primary" type="button" data-action="png" aria-describedby="png-info">${icon('export')} Save PNG</button>
          <small id="png-info" aria-live="polite"></small></div>
        <div><button class="btn" type="button" data-action="save" aria-describedby="json-info">${icon('export')} Save JSON</button>
          <small id="json-info">Always full results${['journal','risk'].includes(ctx.view)?'':', symbol'} and fingerprint.</small></div>
      </div>
      <div class="share-actions">
        <button class="btn" type="button" data-action="copy-png">${icon('chart',15)} Copy PNG</button>
        <button class="btn" type="button" data-action="copy-summary">${icon('code',15)} Copy verdict</button>
      </div>
      <details><summary>Verify a JSON report ${icon('down',16)}</summary>
        <p>Compare results against the original files and settings. A match cannot authenticate a publisher or broker. ${ctx.view==='journal'?'The fingerprint covers the net ledger. It cannot verify a charge breakdown at the same net.':''}</p>
        <input id="check-report" type="file" accept=".json" aria-label="Select report to verify">
      </details>
      <details><summary>${['signals','lab'].includes(ctx.view)?'Detailed CSV and print':'Print or save PDF'} ${icon('down',16)}</summary>
        <p>${['signals','lab'].includes(ctx.view)?'CSV includes times and individual results. ':''}Printouts include visible rows. Review them before sharing.</p>
        <div class="choices">${['signals','lab'].includes(ctx.view)?button('rows','Download detailed CSV','table'):''}
        ${button('print','Print current view or save PDF','print')}</div>
      </details>
      <div id="problem" role="status"></div></section>`]

    case 'clear':return ['Clear the workspace?',`<p>Remove your files and current practice session from the app, and forget any files remembered on this device. The synthetic gold example will return. Saved downloads stay on your device.</p>
      <div class="dialog-actions">${button('dismiss','Cancel')}${button('confirm-clear','Clear data','trash','btn primary')}</div>`]
    case 'reset-session':return ['Restart practice?',`<p>Clear practice orders and conceal the future again. Imported files stay loaded.</p>
      <label>Start at<select id="start-at">${[10,25,50,75].map(n=>option(n,n+'% through history',25)).join('')}</select></label>
      <div class="dialog-actions">${button('dismiss','Cancel')}${button('restart-confirm','Restart','reset','btn primary')}</div>`]
    case 'guide':return ['Research guide',`<p>FX exposure uses dated ECB reference rates. MT5 spreads uses your own paired quotes. Other tools let you replace the labelled examples with local files. Synthetic data includes deliberate trends and losses and follows no exchange calendar.</p>
      ${Object.entries(names).map(([key,label])=>`<h3>${icon(key,17)} ${label}</h3><p>${requirements[key]}</p>`).join('')}
      <p>No broker account or keys are needed. The app stores no files after reload. Results are conditional simulations or summaries of user-supplied history. Past performance cannot predict future returns.</p>
      <a href="./docs/methodology.md" target="_blank" rel="noopener">Read the calculation methods ${icon('arrow',14)}</a>`]
    default:throw Error('Unknown dialog.')
  }
}

export function openDialog(el,action,ctx,r,index) {
  const [title,contents]=dialogContent(action,ctx,r,index)
  el.innerHTML='<header><h2 id="dialog-title">'+title+'</h2>'+small('dismiss','Close window','close')+'</header><div class="dialog-body">'+contents+'</div>'
  if(action==='import')syncImport(el.querySelector('form'))
  if(action==='detail')bindTimeline(el)
  if(action==='review-attempt')bindAttempt(el,index<0?ctx.practiceSample:r.history[index],ctx.data.market)
  if (!el.open) el.showModal()
  if(action==='review-costs')bindImpact(el,ctx,r)
  if(action==='records')connectTour(el)
  if(action==='export')connectCard(el,ctx,r)
  el.scrollTop=0
  // Nobody opened the welcome, so it starts at its title, not with a ring around Close.
  const heading=el.querySelector('#dialog-title')
  if(action==='welcome')heading.tabIndex=-1
  ;(action==='welcome'?heading:el.querySelector('.small')).focus()
}
