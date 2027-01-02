// Browser checks for flows that unit tests cannot reach. Run with the local
// server on 127.0.0.1:4173: node scripts/e2e.mjs <chrome> <outdir>
import { writeFileSync, mkdirSync } from 'node:fs'
import { launch } from './cdp.mjs'
import { template } from '../lib/examples.js'
import { readFileSync } from 'node:fs'
const mt4 = readFileSync(new URL('../test/fixtures/mt4-statement.htm', import.meta.url), 'utf8')
const tvName = 'RSI_Strategy_BINANCE_BTCUSDT_2026-01-05_8f3a1.csv'
const tv = readFileSync(new URL('../test/fixtures/' + tvName, import.meta.url), 'utf8')

const [chrome, out = 'shots'] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const url = 'http://127.0.0.1:4173/'
const results = []
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' · ' + detail : '')) }

// The dataset chip (its name, Synthetic or Local files) stands in the view heading.
const heading = `document.querySelector('#heading')?.innerText ?? ''`
// Opens the import form, attaches the trades template and submits it.
const importTrades = (remember, text = template('trades'), name = 'my-trades.csv', prices = null) => `(async () => {
  document.querySelector('[data-action="import"]').click()
  await new Promise(r => setTimeout(r, 400))
  const form = document.getElementById('import-form')
  form.querySelector('#use-case').value = 'journal'
  form.querySelector('#use-case').dispatchEvent(new Event('change', { bubbles: true }))
  const dt = new DataTransfer()
  dt.items.add(new File([${JSON.stringify(text)}], ${JSON.stringify(name)}, { type: 'text/plain' }))
  const input = document.getElementById('file-trades')
  input.files = dt.files
  input.dispatchEvent(new Event('change', { bubbles: true }))
  if (${JSON.stringify(prices)}) {
    const pt = new DataTransfer()
    pt.items.add(new File([${JSON.stringify(prices)}], 'prices.csv', { type: 'text/plain' }))
    const slot = document.getElementById('file-prices')
    slot.files = pt.files
    slot.dispatchEvent(new Event('change', { bubbles: true }))
  }
  form.elements.remember.checked = ${remember}
  await new Promise(r => setTimeout(r, 200))
  const toast = document.getElementById('toast')
  toast.textContent = ''
  form.requestSubmit()
  for (let i = 0; i < 80 && !/loaded/.test(toast.textContent); i++) await new Promise(r => setTimeout(r, 100))
  return toast.textContent
})()`

for (const [width, height, tag] of [[1440, 960, 'desk'], [390, 844, 'phone']]) {
  const b = await launch({ chrome, width, height, port: 9333 + width })
  try {
    const ready = () => b.until(`document.readyState === 'complete' && Boolean(document.querySelector('#topbar [data-action="import"]'))`, 15000)
    await b.goto(url)
    await ready()
    // A first visit to the bare address opens the welcome once.
    await b.until(`document.getElementById('dialog').open`, 5000).catch(() => {})
    const welcome = await b.evaluate(`document.getElementById('dialog').open ? document.getElementById('dialog-title').textContent : ''`)
    check(`${tag}: first visit shows the welcome`, /What do your trades say/.test(welcome), welcome)
    writeFileSync(`${out}/e2e-${tag}-welcome.png`, await b.shot())
    await b.evaluate(`document.querySelector('#dialog [data-action="review-file"]')?.click()`)
    await b.wait(300)
    const route = await b.evaluate(`document.querySelector('#use-case')?.value ?? ''`)
    check(`${tag}: Check my trades opens the trade import`, route === 'journal', route)
    await b.evaluate(`document.getElementById('dialog').close()`)
    await b.reload()
    await ready()
    await b.wait(1500)
    check(`${tag}: welcome shows only once`, !(await b.evaluate(`document.getElementById('dialog').open`)))
    // SignalProof shows three checks under its result; random entries fill in once the screen settles.
    await b.evaluate(`location.hash='#signals'`)
    await b.wait(3500)
    const chips = await b.evaluate(`[...document.querySelectorAll('.ev-chip')].map(c=>c.dataset.ev+':'+c.querySelector('b').textContent).join(' | ')`)
    check(`${tag}: SignalProof shows three checks`, /luck:.*random:(?!Checking).*sharpe:/.test(chips), chips)
    await b.evaluate(`document.querySelector('.evidence')?.scrollIntoView({block:'center'})`)
    await b.wait(300)
    writeFileSync(`${out}/e2e-${tag}-evidence.png`, await b.shot())
    // Strategy Lab compares the sample signals with random entries on request.
    await b.evaluate(`location.hash='#lab'`)
    await b.wait(2500)
    const compared = await b.evaluate(`(async () => {
      const box = document.querySelector('.lab-extra'); if (!box) return 'no section'
      box.open = true
      const go = box.querySelector('[data-action="random-entries"]')
      // The same signals and costs were already compared on SignalProof, so the Lab reuses the answer.
      if (!go) return 'cached ' + (box.querySelector('.random-line')?.textContent ?? 'no line')
      const t = performance.now(); go.click()
      for (let i = 0; i < 150 && !/made/.test(box.querySelector('.random-line')?.textContent ?? ''); i++) await new Promise(r => setTimeout(r, 100))
      return Math.round(performance.now() - t) + 'ms ' + box.querySelector('.random-line').textContent
    })()`)
    check(`${tag}: Lab compares signals with random entries`, /Random entries in the same market made/.test(compared), compared.slice(0, 220))
    await b.evaluate(`document.querySelector('.random-line')?.scrollIntoView({block:'center'})`)
    await b.wait(400)
    writeFileSync(`${out}/e2e-${tag}-random.png`, await b.shot())
    // The daily P&L calendar sits under the Checkup on the synthetic account.
    await b.evaluate(`location.hash='#journal'`)
    await b.wait(2500)
    const cells = await b.evaluate(`(()=>{const c=document.querySelector('.calendar');if(!c)return -1;c.scrollIntoView({block:'start'});return c.querySelectorAll('.cal-day b').length})()`)
    check(`${tag}: daily P&L calendar shows traded days`, cells > 0, String(cells))
    await b.wait(600)
    writeFileSync(`${out}/e2e-${tag}-calendar.png`, await b.shot())
    await b.evaluate(`window.scrollTo(0,0)`)
    // The Checkup models a day stop on the sample account.
    const stop = await b.evaluate(`(async () => {
      document.querySelector('[data-lens="stop"]')?.click()
      await new Promise(r => setTimeout(r, 600))
      return (document.querySelector('.ck-line')?.textContent ?? '') + ' · ' + (document.querySelector('[data-lens="stop"]')?.textContent ?? '')
    })()`)
    check(`${tag}: Checkup models a day stop`, /Stopping (after|once)|No day called/.test(stop), stop.replace(/\s+/g, ' ').slice(0, 160))
    writeFileSync(`${out}/e2e-${tag}-daystop.png`, await b.shot())
    await b.evaluate(`document.querySelector('[data-lens="timing"]')?.click()`)
    const toastOn = await b.evaluate(importTrades(true))
    check(`${tag}: import with remember`, /Remembered on this device/.test(toastOn), toastOn)
    const firstBar = await b.evaluate(heading)
    await b.reload()
    await ready()
    await b.until(`/Local files/.test(${heading})`)
    const afterReload = await b.evaluate(heading)
    const reopened = await b.evaluate(`document.getElementById('toast').textContent`)
    check(`${tag}: reload reopens the files`, /Reopened your files/.test(reopened), reopened + ' · ' + afterReload.replace(/\s+/g, ' ').slice(0, 80))
    check(`${tag}: same view after reload`, afterReload === firstBar)
    writeFileSync(`${out}/e2e-${tag}-reopened.png`, await b.shot())
    // Clear data forgets the files.
    await b.evaluate(`(async()=>{document.querySelector('button[data-action="clear"]').click();await new Promise(r=>setTimeout(r,400));document.querySelector('[data-action="confirm-clear"]').click();await new Promise(r=>setTimeout(r,800))})()`)
    await b.reload()
    await ready()
    await b.wait(1200)
    check(`${tag}: clear data forgets the files`, /Synthetic/.test(await b.evaluate(heading)))
    // Importing without remember stores nothing.
    await b.evaluate(importTrades(false))
    await b.reload()
    await ready()
    await b.wait(1200)
    check(`${tag}: unticked import is not kept`, /Synthetic/.test(await b.evaluate(heading)))
    // The Lab map leaves with a switch to 3D and comes back whole.
    await b.evaluate(`location.hash='#lab'`)
    await b.wait(900)
    const switched = await b.evaluate(`(async()=>{const wait=()=>new Promise(r=>setTimeout(r,400));document.querySelector('[data-volume]').click();await wait();const space=Boolean(document.querySelector('#lab-probe'));document.querySelector('[data-flat]').click();await wait();return space+' '+document.querySelector('.lab-block')?.textContent})()`)
    check(`${tag}: Lab switches to 3D and back`, /^true 1\.2( bps)?$/.test(switched), switched)
    // An MT4 Detailed Statement opens the Checkup with its two closed trades.
    const mt4Toast = await b.evaluate(importTrades(false, mt4, 'Statement.htm'))
    const count = await b.evaluate(`document.querySelector('.metrics')?.innerText ?? ''`)
    check(`${tag}: MT4 statement imports`, /loaded/.test(mt4Toast) && /2 positions|of 2/.test(count), mt4Toast + ' · ' + count.replace(/\s+/g,' ').slice(0,120))
    writeFileSync(`${out}/e2e-${tag}-mt4.png`, await b.shot())
    // The share image names the entry window that lost most, in Results mode, on this machine's clock:
    // the losing trade opened at 14:02 UTC, 12–16 where the clock is UTC.
    if (tag === 'desk') {
      const card = await b.evaluate(`(async () => {
        document.querySelector('[data-action="export"]')?.click()
        for (let i = 0; i < 30 && !document.getElementById('evidence-image'); i++) await new Promise(r => setTimeout(r, 100))
        document.querySelector('[data-card-mode="full"]')?.click()
        await new Promise(r => setTimeout(r, 300))
        const c = document.getElementById('evidence-image')
        return c ? c.getAttribute('aria-label') + '|' + c.toDataURL('image/png') : ''
      })()`)
      const [label, png = ''] = card.split('|')
      const window = await b.evaluate(`(()=>{const from=Math.floor(new Date(Date.UTC(2026,0,6,14,2)).getHours()/4)*4,two=n=>String(n).padStart(2,'0');return two(from)+'–'+two(from+4)})()`)
      check(`${tag}: share image names the costliest entry hours`, label.includes('Entries ' + window), window + ' · ' + label.slice(0, 160))
      if (png) writeFileSync(`${out}/e2e-${tag}-card.png`, Buffer.from(png.split(',')[1], 'base64'))
      await b.evaluate(`document.getElementById('dialog').close()`)
    }
    // A TradingView List of trades opens the Checkup; the market comes from TradingView's file name.
    const tvToast = await b.evaluate(importTrades(false, tv, tvName))
    const tvCount = await b.evaluate(`document.querySelector('.metrics')?.innerText ?? ''`)
    const tvChecks = await b.evaluate(`[...document.querySelectorAll('[data-trade-checks] .ev-chip')].map(x => x.dataset.ev + ':' + x.querySelector('b').textContent).join(' · ')`)
    check(`${tag}: Checkup shows three checks`, tvChecks.split(' · ').length === 3, tvChecks)
    await b.evaluate(`document.querySelector('[data-trade-checks]')?.scrollIntoView({block:'center'})`)
    writeFileSync(`${out}/e2e-${tag}-trade-checks.png`, await b.shot())
    check(`${tag}: TradingView list of trades imports`, /TradingView/.test(tvToast) && /positions/.test(tvCount), tvToast + ' · ' + tvCount.replace(/\s+/g,' ').slice(0,100))
    // A long list inside the 200,000-row limit still opens: charts and ranges loop over their values
    // rather than spreading them into Math.min, which runs out of stack near 100,000.
    const longList = await b.evaluate(`(async () => {
      const rows = ['id,open_time,close_time,symbol,side,lots,net']
      const t0 = Date.UTC(2025, 0, 6)
      for (let i = 0; i < 50000; i++) {
        const open = new Date(t0 + i * 180000).toISOString(), close = new Date(t0 + i * 180000 + 120000).toISOString()
        rows.push('L' + i + ',' + open + ',' + close + ',XAUUSD,' + (i % 2 ? 'SELL' : 'BUY') + ',0.1,' + (((i * 7919) % 201) - 96) / 10)
      }
      document.querySelector('[data-action="import"]').click()
      await new Promise(r => setTimeout(r, 400))
      const form = document.getElementById('import-form')
      form.querySelector('#use-case').value = 'journal'
      form.querySelector('#use-case').dispatchEvent(new Event('change', { bubbles: true }))
      const dt = new DataTransfer()
      dt.items.add(new File([rows.join('\\n')], 'long-list.csv', { type: 'text/plain' }))
      const input = document.getElementById('file-trades')
      input.files = dt.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
      form.elements.remember.checked = false
      await new Promise(r => setTimeout(r, 200))
      const toast = document.getElementById('toast')
      toast.textContent = ''
      const started = performance.now()
      form.requestSubmit()
      for (let i = 0; i < 600 && !/loaded/.test(toast.textContent) && !document.getElementById('problem')?.textContent; i++) await new Promise(r => setTimeout(r, 100))
      const seconds = ((performance.now() - started) / 1000).toFixed(1)
      const page = document.body.innerText
      const stack = (page.match(/[^\\n]*call stack[^\\n]*/g) ?? []).join(' | ')
      return JSON.stringify({ toast: toast.textContent, problem: document.getElementById('problem')?.textContent ?? '', metrics: document.querySelector('.metrics')?.innerText.replace(/\\s+/g, ' ').slice(0, 80) ?? '', stack, seconds })
    })()`, 90000)
    const long = JSON.parse(longList)
    check(`${tag}: a 50,000-trade list opens`, /loaded/.test(long.toast) && /50,000|50000/.test(long.metrics) && !long.problem, longList)
    check(`${tag}: a 50,000-trade list shows no stack error`, !long.stack, long.stack || long.seconds + ' s')
    writeFileSync(`${out}/e2e-${tag}-long-list.png`, await b.shot())
    // Candles with no symbol column beside the trades: the one market the trades share names them,
    // and the random-trades chip runs.
    const bare = template('prices').split('\n').map(l => l.split(',').filter((_, i) => i !== 1).join(',')).join('\n')
    const withPrices = await b.evaluate(importTrades(false, template('trades'), 'my-trades.csv', bare))
    const randomChip = await b.evaluate(`document.querySelector('[data-trade-checks] [data-ev="random"] b')?.textContent ?? ''`)
    check(`${tag}: trades with candles compare with random trades`, /loaded/.test(withPrices) && /random|Loses/.test(randomChip) && !/Add prices/.test(randomChip), withPrices + ' · ' + randomChip)
    // A channel that writes signals its own way: the review step saves a CSV and says what it skipped.
    const chat = JSON.stringify({ messages: [
      { id: 1, type: 'message', date_unixtime: '1767600000', text: '🔥 GOLD BUY NOW 2650\nSL 2640\nTP1 2660\nTP2 2670' },
      { id: 2, type: 'message', date_unixtime: '1767603600', text: 'XAUUSD SELL 2655-2658 SL 2665 TP 2640' },
      { id: 3, type: 'message', date_unixtime: '1767607200', text: 'Good morning traders' }
    ] })
    const review = await b.evaluate(`(async () => {
      document.querySelector('[data-action="import"]').click()
      await new Promise(r => setTimeout(r, 400))
      const form = document.getElementById('import-form')
      form.querySelector('#use-case').value = 'signals'
      form.querySelector('#use-case').dispatchEvent(new Event('change', { bubbles: true }))
      const dt = new DataTransfer()
      dt.items.add(new File([${JSON.stringify(chat)}], 'result.json', { type: 'application/json' }))
      const input = document.getElementById('file-signals')
      input.files = dt.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
      form.querySelector('.telegram-help').open = true
      form.querySelector('[data-action="telegram-csv"]').click()
      for (let i = 0; i < 30 && !document.getElementById('problem')?.textContent; i++) await new Promise(r => setTimeout(r, 100))
      const said = document.getElementById('problem').textContent
      document.querySelector('dialog[open] [data-action="dismiss"], dialog[open] .close')?.click()
      return said
    })()`)
    check(`${tag}: Telegram export becomes a signal CSV to check`, /Saved 1 of 2 messages/.test(review) && /entry is a zone/.test(review), review)
    // The FX chart opens full screen and closes again.
    const fullChart = await b.evaluate(`(async () => {
      location.hash = '#market'
      await new Promise(r => setTimeout(r, 900))
      const btn = document.querySelector('.fx-expand')
      if (!btn) return 'no button'
      btn.click()
      await new Promise(r => setTimeout(r, 500))
      const main = document.querySelector('.fx-main'), plot = document.querySelector('.fx-plot, .fx-chart .space')
      const open = main.classList.contains('fx-full') && plot.getBoundingClientRect().height > 0.4 * innerHeight
      return (open ? 'open ' : 'closed ') + Math.round(plot.getBoundingClientRect().height) + '/' + innerHeight
    })()`)
    writeFileSync(`${out}/e2e-${tag}-fx-full.png`, await b.shot())
    const closed = await b.evaluate(`(() => { document.querySelector('.fx-expand')?.click(); return document.querySelector('.fx-main')?.classList.contains('fx-full') ? 'still open' : 'closed' })()`)
    const fxCompared = await b.evaluate(`(async () => {
      const cells = [...document.querySelectorAll('.fx-compare button')]
      const before = cells.map(c => c.innerText.replace(/\\s+/g, ' ')).join(' | ')
      cells[1]?.click()
      await new Promise(r => setTimeout(r, 300))
      return before + ' → ' + (document.getElementById('fx-pair')?.value ?? '')
    })()`)
    check(`${tag}: five pairs compare and switch`, /USD\/MYR$/.test(fxCompared) && (fxCompared.match(/%/g) ?? []).length >= 5, fxCompared)
    await b.evaluate(`document.querySelector('.fx-compare button')?.click()`)
    const pinnedLine = await b.evaluate(`(async () => {
      document.querySelector('.fx-pin')?.click()
      await new Promise(r => setTimeout(r, 150))
      document.querySelector('[data-fx="jump"]')?.click()
      await new Promise(r => setTimeout(r, 200))
      const line = document.getElementById('fx-pinned')
      const text = line && !line.hidden ? line.innerText : 'hidden'
      line?.querySelector('[data-unpin]')?.click()
      return text + ' · after unpin ' + (document.getElementById('fx-pinned').hidden ? 'hidden' : 'shown')
    })()`)
    check(`${tag}: a pinned FX window reads against the shown one`, /Pinned EUR\/USD 5 days/.test(pinnedLine) && /(better|worse|the window shown)/.test(pinnedLine) && /after unpin hidden/.test(pinnedLine), pinnedLine)
    check(`${tag}: FX chart opens full screen and closes`, /^open /.test(fullChart) && closed === 'closed', fullChart + ' · ' + closed)
    check(`${tag}: no page errors`, b.errors.length === 0, b.errors.join(' | ').slice(0, 300))
  } catch (err) {
    check(`${tag}: run`, false, err.message)
    writeFileSync(`${out}/e2e-${tag}-failure.png`, await b.shot().catch(() => Buffer.alloc(0)))
  } finally { b.close() }
}
writeFileSync(`${out}/e2e.json`, JSON.stringify(results, null, 2))
if (results.some(r => !r.ok)) process.exit(1)
