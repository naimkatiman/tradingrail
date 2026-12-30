// TradingView's Strategy Tester "List of trades" export, as CSV. Each trade is two rows that share
// a trade number: an entry ("Entry long", "Entry short") and an exit ("Exit long", "Exit short").
// Older exports name the columns Contracts and Profit USD, newer ones Position size (qty) and
// Net P&L USD. The profit already includes the commission set in the strategy, so it is net.
// A trade still open at the end of the test has an exit row whose signal is "Open"; it is left out.
// The export has no symbol column, so one market name stands for the whole strategy.

const find = (keys, test) => keys.find(k => test.test(k))

export function isTradingView(rows) {
  const keys = Object.keys(rows[0] ?? {})
  return keys.includes('trade_#') && keys.includes('type') && keys.some(k => /^date_(time|and_time)$/.test(k))
}

export function tradingViewTrades(rows, symbol = 'STRATEGY') {
  const keys = Object.keys(rows[0])
  const when = find(keys, /^date_(time|and_time)$/)
  const qty = find(keys, /^(contracts|quantity|qty|position_size_\(qty\))$/)
  const profit = find(keys, /^(net_p&l|profit)(_[a-z]{3,4})?$/)
  if (!qty || !profit) throw Error('This TradingView export lacks a size or profit column. Export the List of trades again from the Strategy Tester.')
  const trades = new Map()
  for (const r of rows) {
    const n = r['trade_#'], kind = /^(entry|exit) (long|short)$/i.exec(r.type ?? '')
    if (!n || !kind) throw Error('Trade ' + (n || '?') + ' has a type other than Entry or Exit long or short.')
    const t = trades.get(n) ?? {}
    t[kind[1].toLowerCase()] = r
    t.side = kind[2].toLowerCase() === 'long' ? 'buy' : 'sell'
    trades.set(n, t)
  }
  const out = []
  for (const [n, t] of trades) {
    if (!t.entry || !t.exit || /^open$/i.test(t.exit.signal ?? '')) continue
    out.push({ id: 'TV' + n, symbol, side: t.side, open_time: t.entry[when], close_time: t.exit[when],
      lots: String(t.entry[qty] || t.exit[qty]).replace(/,/g, ''), net: String(t.exit[profit] || t.entry[profit]).replace(/,/g, '') })
  }
  if (!out.length) throw Error('No closed trades in this TradingView export.')
  return out
}
