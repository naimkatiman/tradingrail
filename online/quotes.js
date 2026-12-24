const $ = id => document.getElementById(id)
const symbols = ['XAUUSD', 'EURUSD', 'BTCUSD']
const digits = [3, 5, 2]
const symbolLabel = i => symbols[i].slice(0, 3) + '/USD'
const maxAge = 10000
const quotes = new Map()
function marketIndex(){
  const index=symbols.indexOf(location.hash.slice(1).toUpperCase())
  return index===-1?0:index
}
let active = true, selected = marketIndex(), socket = null, subscribed = false
let failures = 0, retryAt = 0, opened = 0, received = 0, ping = 0
let request = null, pullAfter = 0, timer
const enabled = () => active && !document.hidden

const rows = symbols.map((symbol, i) => {
  const row = document.createElement('button')
  row.className = 'row'
  row.dataset.symbol = symbol
  row.setAttribute('aria-controls', 'focus bars')
  row.innerHTML = '<span class="stamp"><span class="instrument">' + symbolLabel(i) + '</span><span class="method"></span><time></time></span>' +
    '<span class="values">' + ['Bid', 'Ask', 'Spread'].map(key =>
      '<span><small>' + key + '</small><b class="' + key.toLowerCase() + '"></b></span>').join('') + '</span>'
  row.onclick = () => {
    history.replaceState(null,'','#'+symbol)
    selectMarket()
  }
  $('markets').append(row)
  return row
})

function selectMarket(){
  selected=marketIndex()
  $('share-url').hidden=true
  $('share-status').textContent=''
  render()
}
window.addEventListener('hashchange',selectMarket)
$('share').onclick=async()=>{
  const symbol=symbols[selected]
  const link=location.origin+'/quotes/#'+symbol
  try{
    await navigator.clipboard.writeText(link)
    if(symbol===symbols[selected]){
      $('share-url').hidden=true
      $('share-status').textContent='Link copied'
    }
  }catch{
    if(symbol!==symbols[selected])return
    const field=$('share-url')
    if(!(field instanceof HTMLInputElement))return
    field.hidden=false
    field.value=link
    field.select()
    $('share-status').textContent='Copy the selected link'
  }
}

function ingest(q, method) {
  if (!symbols.includes(q?.symbol)) return
  const { symbol, bid, ask } = q
  const old = quotes.get(symbol)
  const t = typeof q.timestamp === 'string' ? Date.parse(q.timestamp) : NaN
  const age = Date.now() - t
  if (!Number.isFinite(t) || age < -2000 || t < old?.t) return
  const closed = q.marketState === 'closed'
  if (closed || q.stale || age >= maxAge || !Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask < bid) {
    quotes.set(symbol, { t, status: closed ? 'Closed' : q.stale || age >= maxAge ? 'Stale' : 'Invalid' })
    return
  }
  const source = typeof q.source === 'string' && q.source.trim() ? q.source.slice(0, 55) : 'Unspecified source'
  if (method === 'Stream') failures = 0
  const history = old?.source === source && t - old.t < maxAge ? old.history : []
  const spread = ask - bid
  if (old?.t !== t || old.bid !== bid || old.ask !== ask || old.source !== source) history.push(spread)
  if (history.length > 60) history.shift()
  quotes.set(symbol, { t, source, method, bid, ask, spread, history })
}

function render() {
  const now = Date.now()
  const retry = Math.max(1, Math.ceil((retryAt - now) / 1000))
  const state = !active ? 'Paused' : document.hidden ? 'Paused' : subscribed ? 'Stream connected'
    : socket ? 'Connecting…' : 'Retry in ' + retry + 's'
  if ($('state').textContent !== state) $('state').textContent = state
  $('state').dataset.mode = subscribed ? 'ready' : active ? 'waiting' : 'off'
  $('start').hidden = active
  $('stop').hidden = !active
  clearTimeout(timer)
  let expiry = Infinity
  for (const [i, row] of rows.entries()) {
    const symbol = symbols[i]
    const value = quotes.get(symbol)
    if (value && !value.status && (now - value.t >= maxAge || now - value.t < -2000)) {
      quotes.set(symbol, { t: value.t, status: 'Stale' })
    }
    const current = quotes.get(symbol)
    const quote = enabled() && current?.history ? current : null
    row.setAttribute('aria-pressed', String(i === selected))
    const method = row.querySelector('.method')
    method.textContent = !active ? 'Paused' : current?.status || quote?.method || 'Waiting'
    method.toggleAttribute('data-snapshot', quote?.method === 'Snapshot')
    const time = row.querySelector('time')
    const utc = quote ? new Date(quote.t).toISOString() : ''
    time.textContent = utc ? utc.slice(11, 19) + ' UTC' : ''
    if (utc) time.dateTime = utc
    else time.removeAttribute('datetime')
    for (const key of ['bid', 'ask', 'spread']) {
      row.querySelector('.' + key).textContent = quote ? quote[key].toFixed(digits[i]) : '‒'
    }
    if (quote) expiry = Math.min(expiry, quote.t + maxAge)
    if (i === selected) draw(quote)
  }
  if (Number.isFinite(expiry)) timer = setTimeout(render, Math.max(0, expiry - Date.now()))
}

function draw(quote) {
  const values = quote?.history || []
  const format = n => n === undefined ? '‒' : n.toFixed(digits[selected])
  const sorted = values.slice().sort((a, b) => a - b)
  const peak = sorted.at(-1)
  $('focus').textContent = symbolLabel(selected) + ' spread'
  $('count').textContent = values.length + (values.length === 1 ? ' observation' : ' observations')
  $('latest').textContent = format(quote?.spread)
  $('median').textContent = format(sorted[Math.floor((sorted.length - 1) / 2)])
  $('peak').textContent = format(peak)
  $('top').textContent = peak === undefined ? '' : format(peak)
  $('origin').textContent = quote ? quote.method + ' · ' + quote.source + ' via BiQuote' : ''
  $('message').parentElement.hidden = !!quote
  $('message').textContent = active ? 'Waiting for a fresh quote' : 'Resume to measure spreads'
  const step = 600 / Math.max(18, values.length)
  $('bars').querySelector('g').replaceChildren(...values.map((value, i) => {
    const bar = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
    const height = peak ? value / peak * 200 : 0
    bar.setAttribute('x', String(i * step))
    bar.setAttribute('y', String(200 - height))
    bar.setAttribute('width', String(step * .82))
    bar.setAttribute('height', String(height))
    return bar
  }))
}

function retry(s) {
  if (s !== socket) return
  socket = null
  subscribed = false
  s?.close()
  for (const [symbol, q] of quotes) if (q.method === 'Stream') quotes.delete(symbol)
  retryAt = Date.now() + Math.min(30000, 1500 * 2 ** Math.min(failures++, 5) + Math.random() * 500)
  render()
}

function openStream() {
  opened = received = ping = Date.now()
  let s
  try { s = new WebSocket('wss://biquote.io/hubs/tick') }
  catch { retry(null); return }
  socket = s
  let hello = false
  const send = message => s.send(JSON.stringify(message) + '\x1e')
  s.onopen = () => { if (socket === s) send({ protocol: 'json', version: 1 }) }
  s.onmessage = event => {
    if (socket !== s || !enabled()) return
    received = Date.now()
    try {
      for (const part of event.data.split('\x1e').filter(Boolean)) {
        const m = JSON.parse(part)
        if (m.error || m.type === 7) { retry(s); return }
        if (!hello) {
          hello = true
          send({ type: 1, target: 'Subscribe', invocationId: '1', arguments: [symbols] })
        } else if (m.type === 3 && m.invocationId === '1') {
          subscribed = true
          request?.abort()
        } else if (m.type === 1 && m.target === 'ReceiveTick') {
          ingest(m.arguments[0], 'Stream')
        }
      }
      render()
    } catch { retry(s) }
  }
  s.onclose = s.onerror = () => retry(s)
}

async function snapshot() {
  const controller = request = new AbortController()
  pullAfter = Date.now() + 15000
  const timeout = setTimeout(() => controller.abort(), 6000)
  try {
    const url = 'https://biquote.io/api/latest?symbols=' + symbols.join('&symbols=') + '&allowStale=false'
    const response = await fetch(url, { credentials: 'omit', cache: 'no-store', redirect: 'error', signal: controller.signal })
    if (response.status === 429 || response.status === 503) {
      const wait = Number(response.headers.get('Retry-After')) || 60
      pullAfter = Date.now() + Math.max(15, wait) * 1000
    }
    if (!response.ok) return
    const data = await response.json()
    if (request !== controller || controller.signal.aborted || !enabled() || subscribed) return
    for (const symbol of symbols) {
      if (data[symbol]?.symbol === symbol) ingest(data[symbol], 'Snapshot')
    }
    render()
  } catch {
    // Keep the board empty until the next valid quote.
  } finally {
    clearTimeout(timeout)
    if (request === controller) request = null
  }
}

function loop() {
  if (!enabled()) return
  const now = Date.now()
  if (!socket && now >= retryAt) openStream()
  if (socket && ((!subscribed && now - opened > 10000) || now - received > 30000)) retry(socket)
  if (socket?.readyState === 1 && now - ping > 12000) {
    ping = now
    socket.send('{"type":6}\x1e')
  }
  if (!subscribed && failures && now >= pullAfter && !request) snapshot()
  if (!subscribed) render()
}

function clearFeed() {
  const old = socket
  socket = null
  old?.close()
  request?.abort()
  request = null
  subscribed = false
  failures = retryAt = 0
  quotes.clear()
  render()
}

$('start').onclick = () => { active = true; loop(); $('stop').focus() }
$('stop').onclick = () => { active = false; clearFeed(); $('start').focus() }
document.addEventListener('visibilitychange', () => document.hidden ? clearFeed() : loop())
window.addEventListener('pagehide', clearFeed)
window.addEventListener('pageshow', e => { if(e.persisted)loop() })
setInterval(loop, 500)
loop()
