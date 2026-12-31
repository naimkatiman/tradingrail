// MetaTrader 4 "Detailed Statement" HTML. Treat HTML as text: never insert the
// report into a document or fetch its resources. Only the English "Closed
// Transactions" table is read. Balance, credit and cancelled pending orders
// are left out, because they are not trades.
const cellsOf = chunk => chunk.split(/<t[dh]\b[^>]*>/i).slice(1).map(cell =>
  cell.split(/<\/t[dh]\s*>/i, 1)[0].replace(/<[^>]*>/g, '').replace(/&nbsp;|&#160;|\u00a0/gi, ' ').replace(/&amp;/gi, '&').trim())
// MT4 groups thousands with spaces: "1 234.56".
const plain = s => String(s ?? '').replace(/ (?=\d{3}(?:\D|$))/g, '')

export function isMt4Statement(text) {
  return /closed\s+transactions\s*:/i.test(text) && /<td[^>]*>\s*ticket\s*<\/td>/i.test(text)
}

export function mt4Positions(text) {
  let keys = null
  let inClosed = false
  const records = []
  for (const chunk of text.split(/<\/tr\s*>/i)) {
    const cells = cellsOf(chunk)
    if (!cells.length) continue
    const first = cells[0].toLowerCase()
    if (/^closed transactions\s*:?$/.test(first)) { inClosed = true; continue }
    if (!inClosed) continue
    if (/^(open trades|working orders|summary|details)\s*:?$/.test(first)) break
    if (!keys) {
      const headers = cells.map(c => c.toLowerCase().replace(/\s*\/\s*/g, '/').replace(/\s+/g, '_'))
      if (headers[0] !== 'ticket') continue
      const prices = headers.map((h, i) => h === 'price' ? i : -1).filter(i => i >= 0)
      if (prices.length !== 2 || !headers.includes('open_time') || !headers.includes('close_time') || !headers.includes('profit')) {
        throw Error('Unrecognised MT4 statement columns. Save the Detailed Statement in English, or use the CSV template.')
      }
      keys = headers
      keys[prices[0]] = 'open_price'
      keys[prices[1]] = 'close_price'
      continue
    }
    const type = (cells[2] ?? '').toLowerCase()
    if (type !== 'buy' && type !== 'sell') continue
    if (cells.length < keys.length) throw Error('Incomplete MT4 statement row ' + cells[0] + '. Save the full Detailed Statement again.')
    const r = Object.fromEntries(keys.map((k, i) => [k, cells[i]]))
    records.push({
      position: r.ticket, symbol: r.item, type, open_time: r.open_time, close_time: r.close_time,
      volume: plain(r.size), s_l: plain(r['s/l']), profit: plain(r.profit),
      commission: plain(r.commission), swap: plain(r.swap), fee: plain(r.taxes)
    })
    if (records.length > 50000) throw Error('Limit the statement to 50000 positions.')
  }
  if (!records.length) throw Error('No closed buy or sell trades in this MT4 statement. Check the period you saved.')
  return records
}
