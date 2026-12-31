// Artificial paths for exploring the interface. Includes planted trends, size
// changes, missing stops, a deposit and a temporary open loss. No market feed.
export function example(symbol = 'XAUUSD') {
  if (!['XAUUSD','BTCUSDT'].includes(symbol)) throw Error('Unknown example market.')
  const gold = symbol === 'XAUUSD'
  let seed = gold ? 3911 : 5227
  function random() {
    seed = (Math.imul(1664525,seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const bars = [], signals = [], trades = [], equity = []
  const start = Date.UTC(2026,0,5,0,0)
  const step = 900000
  let price = gold ? 2640 : 68000, balance = 10000
  const unit = gold ? 0.0025 : 0.005
  const round = v => Math.round(v*100)/100
  for (let i=0; i<128; i++) {
    const t = start + i*step*16
    const dir = random() < 0.5 ? -1 : 1
    const entry = price
    const risk = price*unit
    const id = 'HG-' + (1001+i)
    const drift = (i>=44 && i<65 ? -0.074 : gold ? 0.055 : 0.035) * dir
    signals.push({ id, symbol, t, dir, kind:'market', entry, stop:round(entry-dir*risk),
      target:round(entry+dir*risk*1.6), until:null, edited:i === 26 || i === 87 })
    for (let j=0; j<16; j++) {
      const o = price
      const c = round(price + risk*((random()+random()-1)*0.82 + drift))
      const h = round(Math.max(o,c) + risk*0.19*random())
      const l = round(Math.min(o,c) - risk*0.19*random())
      bars.push({ t:t+j*step, o, h, l, c })
      price = c
    }
    const flow = i === 72 ? 1250 : 0
    const lots = i%11 === 4 ? 0.3 : i%7 === 0 ? 0.15 : 0.1
    const net = round((random() < 0.54 ? 1.12 : -1) * (190+random()*280)*lots)
    const open = i%11 === 4 ? t - 50*60000 : t
    trades.push({ id, symbol, dir, open, t:t+step*12, lots, net, hasStop:i%13 !== 4 })
    equity.push({ t, balance, equity:round(balance - (i === 0 ? 0 : random()*270) -
      Math.max(0,1 - Math.abs(i-52)/12)*1850), flow: i === 73 ? 1250 : 0 })
    balance = round(balance + net + flow)
  }
  equity.push({ t:start+bars.length*step,balance,equity:balance,flow:0 })
  return { market:{symbol,step,bars}, signals, trades, equity, skipped:0, demo:true }
}

// Simulated costs already included in the example net. Keep the CSV sample
// net-only so it still round-trips and exercises missing cost data.
export function exampleWithCharges(symbol = 'XAUUSD') {
  return addExampleCharges(example(symbol))
}

function addExampleCharges(data) {
  const trades = data.trades.map(row => {
    const overnight = Math.floor(row.open/86400000) !== Math.floor(row.t/86400000)
    const cost = cents => Math.round(cents*row.lots)/100
    const charges = { commission:cost(-700), fee:cost(-40), swap:overnight ? cost(row.dir === 1 ? -120 : 40) : 0 }
    return { ...row, charges }
  })
  return { ...data, trades }
}

export const templates = {
  prices:'time,symbol,open,high,low,close',
  ticks:'time,symbol,bid,ask',
  signals:'id,time,symbol,side,kind,entry,stop,target,expires,edited',
  itemized:'id,open_time,close_time,symbol,side,lots,profit,commission,fee,swap,sl',
  trades:'id,open_time,close_time,symbol,side,lots,net,sl',
  equity:'time,balance,equity,flow'
}

// Only synthetic data is used for template downloads.
export function template(kind, symbol = 'XAUUSD') {
  const data = example(symbol)
  const date = t => new Date(t).toISOString()
  const side = d => d === 1 ? 'BUY' : 'SELL'
  let rows
  if (kind === 'signals') rows = data.signals.map(s => [s.id,date(s.t),symbol,side(s.dir),s.kind,s.entry,s.stop,s.target,'',s.edited])
  if (kind === 'prices') rows = data.market.bars.map(b => [date(b.t),symbol,b.o,b.h,b.l,b.c])
  if (kind === 'ticks') rows = data.market.bars.flatMap(b => Array.from({length:15},(_,i) => {
    const mid = b.o + (b.c-b.o)*i/15
    return [date(b.t+i*60000),symbol,(mid-0.1).toFixed(2),(mid+0.1).toFixed(2)]
  }))
  if (kind === 'equity') rows = data.equity.map(p => [date(p.t),p.balance,p.equity,p.flow])
  if (kind === 'trades') rows = data.trades.map((r,i) => [r.id,date(r.open),date(r.t),symbol,side(r.dir),r.lots,r.net,r.hasStop?data.signals[i].stop:0])
  if (kind === 'itemized') rows = addExampleCharges(data).trades.map((r,i)=>{
    const {commission,fee,swap}=r.charges
    const profit=(r.net-commission-fee-swap).toFixed(2)
    return [r.id,date(r.open),date(r.t),symbol,side(r.dir),r.lots,profit,commission,fee,swap,r.hasStop?data.signals[i].stop:0]
  })
  if (!rows) throw Error('Unknown template.')
  return [templates[kind],...rows.map(row => row.join(','))].join('\n') + '\n'
}
